export const IPC = {
  Status: 'mcphub:status',
  Log: 'mcphub:log',
  LogClear: 'mcphub:log:clear',
  Quit: 'mcphub:quit',
  OpenExternal: 'mcphub:open-external',
  ToggleLog: 'mcphub:toggle-log',
} as const;

export interface StatusPayload {
  port: number;
  state: 'running' | 'starting' | 'stopped';
  pid?: number;
  connected: number;
  total: number;
  uptimeSec: number;
  settingsPath: string;
}

export interface LogPayload {
  lines: string[];
}
