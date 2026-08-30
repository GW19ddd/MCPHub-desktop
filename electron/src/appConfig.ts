import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { APP_CONFIG_FILENAME, APP_NAME } from './constants.js';

export interface AppConfig {
  adminPassword?: string;
  lastPort?: number;
  autoLogin?: boolean;
  autostart?: boolean;
  firstRun?: boolean;
}

// Env override for tests; in production electron's app.getPath('appData') would
// be used, but it is unavailable in a plain Node test environment so we derive
// the app data dir from os.homedir() instead.
export function getAppDataDir(): string {
  const override = process.env.MCPHUB_APP_DATA;
  if (override) {
    return override;
  }
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(home, 'AppData', 'Roaming', APP_NAME);
  }
  return path.join(home, '.mcphub-desktop');
}

function configFilePath(): string {
  return path.join(getAppDataDir(), APP_CONFIG_FILENAME);
}

export function loadAppConfig(): AppConfig {
  const file = configFilePath();
  if (!fs.existsSync(file)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw) as AppConfig;
  } catch {
    return {};
  }
}

export function saveAppConfig(cfg: AppConfig): void {
  const dir = getAppDataDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configFilePath(), JSON.stringify(cfg, null, 2), 'utf8');
}
