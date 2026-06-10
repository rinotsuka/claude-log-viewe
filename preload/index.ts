/**
 * The only renderer↔main bridge (ADR 0001, security invariant 2). Exposes the exact
 * `ClaudeLogViewerAPI` surface as `window.api` via contextBridge — request/response
 * methods over `ipcRenderer.invoke`, and `on*` event subscriptions that each return an
 * unsubscribe function. There is deliberately **no** generic "invoke arbitrary channel"
 * escape hatch.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type ClaudeLogViewerAPI } from '@shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: ClaudeLogViewerAPI = {
  getLogRoot: () => ipcRenderer.invoke(IPC.logRootGet, {}),
  setLogRoot: (req) => ipcRenderer.invoke(IPC.logRootSet, req),
  listProjects: () => ipcRenderer.invoke(IPC.projectsList, {}),
  listSessions: (req) => ipcRenderer.invoke(IPC.sessionsList, req),
  openSession: (req) => ipcRenderer.invoke(IPC.sessionOpen, req),
  listSessionPrompts: (req) => ipcRenderer.invoke(IPC.sessionPrompts, req),
  closeSession: (req) => ipcRenderer.invoke(IPC.sessionClose, req),
  loadAgentRun: (req) => ipcRenderer.invoke(IPC.agentRunLoad, req),
  loadToolResult: (req) => ipcRenderer.invoke(IPC.toolResultLoad, req),
  setFollow: (req) => ipcRenderer.invoke(IPC.followSet, req),
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet, {}),
  setSettings: (req) => ipcRenderer.invoke(IPC.settingsSet, req),

  onSessionDelta: (cb) => subscribe(IPC.sessionDelta, cb),
  onSessionNewFile: (cb) => subscribe(IPC.sessionNewFile, cb),
  onActiveChanged: (cb) => subscribe(IPC.projectActiveChanged, cb),
  onLogRootError: (cb) => subscribe(IPC.logRootError, cb),
};

contextBridge.exposeInMainWorld('api', api);
