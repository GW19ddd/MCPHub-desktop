import { randomBytes } from 'crypto';
import * as path from 'path';

import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';

import { AuthManager } from './auth.js';
import { BackendProcess } from './backend.js';
import {
  getAppDataDir,
  loadAppConfig,
  saveAppConfig,
} from './appConfig.js';
import {
  AUTH_TOKEN_KEY,
  DEFAULT_ADMIN_USERNAME,
  LOG_RING_BUFFER_SIZE,
  PORT_RANGE_END,
  PORT_RANGE_START,
  STATUS_PUSH_INTERVAL_MS,
} from './constants.js';
import { IPC, type StatusPayload } from './ipc.js';
import { RingBuffer } from './logger.js';
import { findFreePort } from './portProbe.js';
import { buildInjectedScript } from './uiInject.js';

const LOG_FLUSH_INTERVAL_MS = 100;
const DEV_RESOURCES_DIR_OVERRIDE = process.env.MCPHUB_DEV_RESOURCES_DIR;

const hiddenStartup = process.argv.includes('--hidden');

let quitting = false;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let backend: BackendProcess | null = null;
let auth: AuthManager | null = null;

// Mutable runtime status pushed to the renderer over IPC.
let port = 0;
let state: StatusPayload['state'] = 'stopped';
let pid: number | undefined;
let connected = 0;
let total = 0;
let startedAt = 0;

const logBuffer = new RingBuffer<string>(LOG_RING_BUFFER_SIZE);
let logFlushTimer: NodeJS.Timeout | null = null;
let statusTimer: NodeJS.Timeout | null = null;
let pendingLogLines: string[] = [];
let tokenInjected = false;
let suppressBalloon = false;

// Resolve the backend resources root for both packaged and dev layouts.
// Packaged: <process.resourcesPath>/backend (dist/, frontend/dist/,
// mcp_settings.json, package.json). Dev: the repo root. The backend entry
// <resourcesDir>/dist/index.js is used to decide which layout is present.
function resolveResourcesDir(): string {
  const packaged = path.join(process.resourcesPath, 'backend');
  if (DEV_RESOURCES_DIR_OVERRIDE) {
    return DEV_RESOURCES_DIR_OVERRIDE;
  }
  // electron/dist -> electron -> repo root
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const packagedEntry = path.join(packaged, 'dist', 'index.js');
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs');
    if (fs.existsSync(packagedEntry)) {
      return packaged;
    }
  } catch {
    // ignore; fall through to repo root
  }
  return repoRoot;
}

function generatePassword(): string {
  return randomBytes(24).toString('base64url');
}

function setState(next: StatusPayload['state']): void {
  state = next;
  if (next === 'stopped') {
    pid = undefined;
  }
  pushStatus();
}

function uptimeSec(): number {
  return startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
}

function pushStatus(): void {
  if (!win || win.isDestroyed()) {
    return;
  }
  const payload: StatusPayload = {
    port,
    state,
    pid,
    connected,
    total,
    uptimeSec: uptimeSec(),
    settingsPath: getAppDataDir(),
  };
  win.webContents.send(IPC.Status, payload);
}

function flushLogs(): void {
  if (pendingLogLines.length === 0 || !win || win.isDestroyed()) {
    return;
  }
  const lines = pendingLogLines;
  pendingLogLines = [];
  win.webContents.send(IPC.Log, { lines });
}

function onLog(line: string): void {
  logBuffer.push(line);
  pendingLogLines.push(line);
}

function showWindow(): void {
  if (!win || win.isDestroyed()) {
    return;
  }
  if (win.isMinimized()) {
    win.restore();
  }
  win.show();
  win.focus();
}

function buildTrayMenu(): void {
  if (!tray) {
    return;
  }
  const loginItem = app.getLoginItemSettings();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Show window',
        click: () => showWindow(),
      },
      {
        label: 'Open in browser',
        click: () => {
          void shell.openExternal(`http://localhost:${port}`);
        },
      },
      {
        label: 'Toggle logs',
        click: () => {
          showWindow();
          win?.webContents.send(IPC.ToggleLog);
        },
      },
      { type: 'separator' },
      {
        label: 'Restart backend',
        click: () => {
          void restartBackend();
        },
      },
      { type: 'separator' },
      {
        label: 'Start at login',
        type: 'checkbox',
        checked: loginItem.openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({
            openAtLogin: item.checked,
            args: hiddenStartup ? ['--hidden'] : [],
          });
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          app.quit();
        },
      },
    ])
  );
}

async function initAuthAndWindow(): Promise<void> {
  if (!win || win.isDestroyed()) {
    return;
  }
  const adminPassword = loadAppConfig().adminPassword;
  if (!adminPassword) {
    // Config missing; show login page for manual entry.
    return;
  }
  auth = new AuthManager({
    baseUrl: `http://127.0.0.1:${port}`,
    username: DEFAULT_ADMIN_USERNAME,
    password: adminPassword,
  });
  let token: string | null = null;
  try {
    token = await auth.ensureLoggedIn();
  } catch {
    // Login failed; leave the login page up for manual entry.
    token = null;
  }
  if (token) {
    tokenInjected = false;
    // Remove any previously registered handler to avoid accumulating
    // listeners across backend restarts.
    win.webContents.removeAllListeners('did-finish-load');
    win.webContents.on('did-finish-load', () => {
      void injectToken(token);
      void win?.webContents.executeJavaScript(buildInjectedScript(), true);
    });
  }
}

async function injectToken(token: string): Promise<void> {
  if (!win || win.isDestroyed() || tokenInjected) {
    return;
  }
  try {
    const existing = (await win.webContents.executeJavaScript(
      `localStorage.getItem(${JSON.stringify(AUTH_TOKEN_KEY)})`,
      true
    )) as string | null;
    if (existing === token) {
      tokenInjected = true;
      return;
    }
    await win.webContents.executeJavaScript(
      `localStorage.setItem(${JSON.stringify(AUTH_TOKEN_KEY)}, ${JSON.stringify(token)}); true`,
      true
    );
    tokenInjected = true;
    win.webContents.reload();
  } catch {
    // The page may not be ready yet; the did-finish-load handler retries.
  }
}

async function pollStats(): Promise<void> {
  if (!auth) {
    connected = 0;
    total = 0;
    return;
  }
  try {
    const stats = await auth.getMcpStats();
    connected = stats?.connected ?? 0;
    total = stats?.total ?? 0;
  } catch {
    connected = 0;
    total = 0;
  }
}

async function startBackend(): Promise<void> {
  const cfg = loadAppConfig();
  const found = await findFreePort(PORT_RANGE_START, PORT_RANGE_END);
  port = found;
  cfg.lastPort = found;

  const adminPassword = cfg.adminPassword ?? generatePassword();
  cfg.adminPassword = adminPassword;
  cfg.firstRun = cfg.firstRun ?? true;
  saveAppConfig(cfg);

  const resourcesDir = resolveResourcesDir();
  const appDataDir = getAppDataDir();

  startedAt = Date.now();
  setState('starting');

  backend = new BackendProcess({
    resourcesDir,
    appDataDir,
    port,
    adminPassword,
    events: {
      onLog,
      onExit: (code, signal) => {
        if (quitting) {
          return;
        }
        setState('stopped');
        if (suppressBalloon) {
          suppressBalloon = false;
        } else {
          showTrayBalloon('MCPHub backend stopped', `code=${code} signal=${signal}`);
        }
      },
      onReady: (readyPort) => {
        setState('running');
        void initAuthAndWindow();
      },
    },
  });

  await backend.start();
  pid = backend.pid;
}

async function restartBackend(): Promise<void> {
  if (quitting) {
    return;
  }
  suppressBalloon = true;
  if (backend) {
    await backend.stop();
  }
  await startBackend();
}

function showTrayBalloon(title: string, body: string): void {
  if (process.platform === 'win32' && tray) {
    tray.displayBalloon({ title, content: body });
  }
}

function showFirstRunNotificationIfNeeded(): void {
  const cfg = loadAppConfig();
  if (!cfg.firstRun || process.platform !== 'win32' || !Notification.isSupported()) {
    return;
  }
  new Notification({
    title: 'MCPHub',
    body: 'MCPHub is still running in the system tray',
  }).show();
  cfg.firstRun = false;
  saveAppConfig(cfg);
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win?.hide();
      showFirstRunNotificationIfNeeded();
    }
  });

  win.on('closed', () => {
    win = null;
  });

  void win.loadURL(`http://127.0.0.1:${port}`);
}

function createTray(): void {
  const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'icon.png'));
  icon.setTemplateImage(false);
  tray = new Tray(icon);
  tray.setToolTip('MCPHub');
  tray.on('click', () => showWindow());
  buildTrayMenu();
}

function registerIpc(): void {
  ipcMain.on(IPC.LogClear, () => {
    logBuffer.clear();
    pendingLogLines = [];
  });
  ipcMain.on(IPC.Quit, () => {
    app.quit();
  });
  ipcMain.on(IPC.OpenExternal, (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      void shell.openExternal(url);
    }
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow();
  });

  app.whenReady().then(async () => {
    registerIpc();
    createTray();

    logFlushTimer = setInterval(flushLogs, LOG_FLUSH_INTERVAL_MS);

    // Status push loop.
    statusTimer = setInterval(() => {
      void pollStats();
      pushStatus();
    }, STATUS_PUSH_INTERVAL_MS);

    await startBackend();
    createWindow();
    if (!hiddenStartup) {
      showWindow();
    }
  });
}

app.on('window-all-closed', () => {
  // Keep running in the tray; do not quit.
});

app.on('before-quit', (e) => {
  if (quitting) {
    return;
  }
  quitting = true;
  e.preventDefault();
  if (logFlushTimer) {
    clearInterval(logFlushTimer);
    logFlushTimer = null;
  }
  if (statusTimer) {
    clearInterval(statusTimer);
    statusTimer = null;
  }
  const cleanup = async () => {
    if (backend) {
      await backend.stop();
    }
    app.exit(0);
  };
  void cleanup();
});
