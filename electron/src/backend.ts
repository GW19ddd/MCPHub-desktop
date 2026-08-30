import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { HEALTH_POLL_INTERVAL_MS } from './constants.js';

export interface BackendEvents {
  onLog: (line: string) => void;
  onExit: (code: number | null, signal: NodeJS.Signals | null) => void;
  onReady: (port: number) => void;
}

export interface BackendProcessOptions {
  /** Backend resources root (contains dist/, frontend/dist/, mcp_settings.json, package.json). */
  resourcesDir: string;
  /** App data dir (%APPDATA%/MCPHub or ~/.mcphub-desktop). */
  appDataDir: string;
  port: number;
  adminPassword: string;
  events: BackendEvents;
}

const STOP_TIMEOUT_MS = 5000;

export class BackendProcess {
  private child: ChildProcess | undefined;
  private readonly opts: BackendProcessOptions;
  private startedAt = 0;
  private pollTimer: NodeJS.Timeout | undefined;

  constructor(opts: BackendProcessOptions) {
    this.opts = opts;
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  async start(): Promise<void> {
    const { resourcesDir, appDataDir, port, adminPassword, events } = this.opts;

    // Ensure the app data dir and seed mcp_settings.json if not present yet.
    fs.mkdirSync(appDataDir, { recursive: true });
    const settingsDest = path.join(appDataDir, 'mcp_settings.json');
    if (!fs.existsSync(settingsDest)) {
      fs.copyFileSync(path.join(resourcesDir, 'mcp_settings.json'), settingsDest);
    }

    const entry = path.join(resourcesDir, 'dist', 'index.js');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      MCPHUB_SETTING_PATH: settingsDest,
      ADMIN_PASSWORD: adminPassword,
      NODE_ENV: 'production',
    };

    const child = spawn(process.execPath, [entry], {
      cwd: resourcesDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;
    this.startedAt = Date.now();

    const onChunk = (chunk: Buffer | string) => {
      const text = chunk.toString();
      for (const line of text.split(/\r?\n/)) {
        if (line.trim().length > 0) {
          events.onLog(line);
        }
      }
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);

    child.on('exit', (code, signal) => {
      this.clearPoll();
      this.child = undefined;
      events.onExit(code, signal);
    });

    this.pollTimer = setInterval(() => {
      void this.pollHealth();
    }, HEALTH_POLL_INTERVAL_MS);
  }

  private async pollHealth(): Promise<void> {
    if (!this.child) {
      this.clearPoll();
      return;
    }
    try {
      const res = await fetch(`http://127.0.0.1:${this.opts.port}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        this.clearPoll();
        this.opts.events.onReady(this.opts.port);
      }
    } catch {
      // Backend not ready yet; keep polling.
    }
  }

  async stop(): Promise<void> {
    this.clearPoll();
    const child = this.child;
    if (!child) {
      return;
    }
    this.child = undefined;

    if (child.exitCode !== null || child.signalCode !== null) {
      // Already exited.
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const settle = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      child.once('exit', settle);

      child.kill('SIGTERM');

      // Force kill after the grace period.
      const timeout = setTimeout(() => {
        if (!settled) {
          child.kill('SIGKILL');
        }
      }, STOP_TIMEOUT_MS);

      child.once('exit', () => clearTimeout(timeout));
    });
  }

  private clearPoll(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  get upTimeMs(): number {
    return this.startedAt ? Date.now() - this.startedAt : 0;
  }
}
