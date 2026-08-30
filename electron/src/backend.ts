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
const POLL_FETCH_TIMEOUT_MS = 2000;

// Injectable for tests; default spawns a real child process.
export type SpawnFn = (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; stdio: ['ignore', 'pipe', 'pipe'] }
) => ChildProcess;

export class BackendProcess {
  private child: ChildProcess | undefined;
  private readonly opts: BackendProcessOptions;
  private startedAt = 0;
  private pollTimer: NodeJS.Timeout | undefined;
  private readyFired = false;

  constructor(opts: BackendProcessOptions) {
    this.opts = opts;
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  async start(spawnFn: SpawnFn = spawn): Promise<void> {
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

    const child = spawnFn(process.execPath, [entry], {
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
          try {
            events.onLog(line);
          } catch {
            // An error in a consumer log handler must not crash the process.
          }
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

    // A failed spawn (e.g. ENOENT) emits 'error' rather than 'exit'.
    child.on('error', (err) => {
      this.clearPoll();
      this.child = undefined;
      events.onExit(null, null);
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
        signal: AbortSignal.timeout(POLL_FETCH_TIMEOUT_MS),
      });
      // The backend may have been stopped while the request was in flight.
      if (!this.child) {
        return;
      }
      if (res.ok && !this.readyFired) {
        this.readyFired = true;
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

    // A child that never spawned (error) or already exited has nothing to kill.
    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const settle = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve();
        }
      };

      // Settle on either 'exit' or 'error' so stop() never hangs on a
      // child that failed to spawn.
      child.once('exit', settle);
      child.once('error', settle);

      try {
        child.kill('SIGTERM');
      } catch {
        settle();
        return;
      }

      // Force kill after the grace period.
      const timeout = setTimeout(() => {
        if (!settled) {
          try {
            child.kill('SIGKILL');
          } catch {
            settle();
          }
        }
      }, STOP_TIMEOUT_MS);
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
