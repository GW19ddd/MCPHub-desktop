import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

import { IPC, type LogPayload, type StatusPayload } from './ipc.js';

interface McphubApi {
  onStatus: (cb: (payload: StatusPayload) => void) => () => void;
  onLog: (cb: (payload: LogPayload) => void) => () => void;
  onToggleLog: (cb: () => void) => () => void;
  clearLog: () => void;
  quit: () => void;
  openExternal: (url: string) => void;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: McphubApi = {
  onStatus: (cb) => subscribe(IPC.Status, cb),
  onLog: (cb) => subscribe(IPC.Log, cb),
  onToggleLog: (cb) => subscribe(IPC.ToggleLog, cb),
  clearLog: () => ipcRenderer.send(IPC.LogClear),
  quit: () => ipcRenderer.send(IPC.Quit),
  openExternal: (url: string) => ipcRenderer.send(IPC.OpenExternal, url),
};

contextBridge.exposeInMainWorld('mcphub', api);
