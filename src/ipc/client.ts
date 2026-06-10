/**
 * Renderer-side typed wrappers over `window.api` (the preload bridge). The renderer
 * imports *only* this module to reach the main process — it never touches `fs`, `path`,
 * or `electron` directly (ADR 0001; enforced by the eslint rule on `src/**`).
 */
import type {
  ActiveChanged,
  AgentRunResult,
  ClaudeLogViewerAPI,
  LogRootError,
  NewFile,
  OpenSessionResult,
  Project,
  PromptNavItem,
  SessionDelta,
  SessionMeta,
  SetLogRootResult,
  Settings,
  ToolResultResult,
} from '@shared/types';

function api(): ClaudeLogViewerAPI {
  if (typeof window === 'undefined' || !window.api) {
    throw new Error('window.api is unavailable — the preload bridge did not load.');
  }
  return window.api;
}

/* ----- request/response ----------------------------------------------------- */

export const getLogRoot = (): Promise<{ path: string }> => api().getLogRoot();
export const setLogRoot = (path: string): Promise<SetLogRootResult> => api().setLogRoot({ path });
export const listProjects = (): Promise<{ projects: Project[] }> => api().listProjects();
export const listSessions = (
  projectId: string,
): Promise<{ sessions: SessionMeta[]; activeSessionId: string | null }> =>
  api().listSessions({ projectId });
export const openSession = (
  projectId: string,
  sessionId: string,
  follow: boolean,
): Promise<OpenSessionResult> => api().openSession({ projectId, sessionId, follow });
export const listSessionPrompts = (
  projectId: string,
  sessionId: string,
): Promise<{ prompts: PromptNavItem[] }> => api().listSessionPrompts({ projectId, sessionId });
export const closeSession = (sessionId: string): Promise<{ ok: true }> =>
  api().closeSession({ sessionId });
export const loadAgentRun = (sessionId: string, agentId: string): Promise<AgentRunResult> =>
  api().loadAgentRun({ sessionId, agentId });
export const loadToolResult = (sessionId: string, toolUseId: string): Promise<ToolResultResult> =>
  api().loadToolResult({ sessionId, toolUseId });
export const setFollow = (sessionId: string, enabled: boolean): Promise<{ ok: true }> =>
  api().setFollow({ sessionId, enabled });
export const getSettings = (): Promise<Settings> => api().getSettings();
export const setSettings = (patch: Partial<Settings>): Promise<Settings> =>
  api().setSettings(patch);

/* ----- event subscriptions (each returns an unsubscribe fn) ----------------- */

export const onSessionDelta = (cb: (p: SessionDelta) => void): (() => void) =>
  api().onSessionDelta(cb);
export const onSessionNewFile = (cb: (p: NewFile) => void): (() => void) =>
  api().onSessionNewFile(cb);
export const onActiveChanged = (cb: (p: ActiveChanged) => void): (() => void) =>
  api().onActiveChanged(cb);
export const onLogRootError = (cb: (p: { error: LogRootError }) => void): (() => void) =>
  api().onLogRootError(cb);
