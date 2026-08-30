import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { loadAppConfig, saveAppConfig } from '../src/appConfig.js';

describe('appConfig', () => {
  let tmpDir: string;
  const originalAppData = process.env.MCPHUB_APP_DATA;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcphub-test-'));
    process.env.MCPHUB_APP_DATA = tmpDir;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (originalAppData === undefined) {
      delete process.env.MCPHUB_APP_DATA;
    } else {
      process.env.MCPHUB_APP_DATA = originalAppData;
    }
  });

  it('returns {} when config file does not exist', () => {
    expect(loadAppConfig()).toEqual({});
  });

  it('round-trips all fields through save/load', () => {
    const cfg = {
      adminPassword: 'secret',
      lastPort: 3005,
      autoLogin: true,
      autostart: false,
      firstRun: false,
    };
    saveAppConfig(cfg);
    expect(loadAppConfig()).toEqual(cfg);
  });

  it('creates the app data directory on save', () => {
    const nested = path.join(tmpDir, 'does', 'not', 'exist');
    process.env.MCPHUB_APP_DATA = nested;
    saveAppConfig({ lastPort: 3001 });
    expect(fs.existsSync(path.join(nested, 'app-config.json'))).toBe(true);
  });

  it('returns {} for corrupted JSON without throwing', () => {
    fs.writeFileSync(path.join(tmpDir, 'app-config.json'), '{ not valid json', 'utf8');
    expect(loadAppConfig()).toEqual({});
  });
});
