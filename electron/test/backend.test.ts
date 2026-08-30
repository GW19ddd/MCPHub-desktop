import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { BackendProcess, type SpawnFn } from '../src/backend.js';

// A minimal fake child that behaves like a real ChildProcess for the subset of
// APIs BackendProcess touches: EventEmitter + pid + kill + (never) exiting.
function fakeChild(pid: number): EventEmitter & {
  pid: number;
  kill: jest.Mock<boolean>;
  stdout: EventEmitter;
  stderr: EventEmitter;
} {
  const child = new EventEmitter() as EventEmitter & {
    pid: number;
    kill: jest.Mock<boolean>;
    stdout: EventEmitter;
    stderr: EventEmitter;
  };
  child.pid = pid;
  child.kill = jest.fn(() => true);
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

describe('BackendProcess spawn error handling', () => {
  let resourcesDir: string;
  let appDataDir: string;

  beforeEach(() => {
    resourcesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcphub-res-'));
    appDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcphub-app-'));
    // start() seeds mcp_settings.json from resourcesDir if absent in appDataDir.
    fs.writeFileSync(path.join(resourcesDir, 'mcp_settings.json'), '{}', 'utf8');
  });

  afterEach(() => {
    fs.rmSync(resourcesDir, { recursive: true, force: true });
    fs.rmSync(appDataDir, { recursive: true, force: true });
  });

  it('fires onExit(null, null) when spawn fails and stop() does not hang', async () => {
    const onExit = jest.fn();
    const onReady = jest.fn();
    const onLog = jest.fn();

    const child = fakeChild(9999);
    // Simulate a failed spawn: emit 'error' asynchronously.
    const spawnFn: SpawnFn = jest.fn(() => {
      setImmediate(() => child.emit('error', new Error('ENOENT')));
      return child as never;
    });

    const backend = new BackendProcess({
      resourcesDir,
      appDataDir,
      port: 3005,
      adminPassword: 'secret',
      events: { onLog, onExit, onReady },
    });

    await backend.start(spawnFn);
    // Give the fake child time to emit its error.
    await new Promise((r) => setImmediate(r));

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledWith(null, null);
    expect(backend.pid).toBeUndefined();
    expect(onReady).not.toHaveBeenCalled();

    // stop() must not hang on a child that failed to spawn.
    await expect(
      Promise.race([backend.stop(), new Promise((r) => setTimeout(r, 2000).unref())])
    ).resolves.toBeUndefined();
  });
});
