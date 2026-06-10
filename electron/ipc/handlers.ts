/**
 * IPC registration — the renderer↔main trust boundary's main-process half
 * (contracts/ipc-contract.md). A typed `handle()` registrar keyed by channel name wires
 * each contracted channel to the privileged `electron/log/**` + `electron/settings/**`
 * modules. Event push (`send`) goes out via the main window. Channels are added
 * phase-by-phase; this file currently wires settings + logRoot:get (T013) and the US1
 * navigation/open channels (T025).
 */
import { join } from 'node:path';
import fs from 'node:fs';
import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import {
  IPC,
  PREAMBLE_PROMPT_UUID,
  type OpenSessionResult,
  type SessionSummary,
  type Settings,
} from '@shared/types';
import { getLogRoot, getSettings, setSettings } from '../settings/store';
import { inspectLogRoot, listProjects, validateLogRootPath } from '../log/logRoot';
import { isSafeId, listSessions, resolveSessionPath } from '../log/sessions';
import { buildSessionPrompts, buildSessionSnapshot } from '../log/openSession';
import { loadAgentRunItems } from '../log/agentRun';
import { readToolResultSpillover } from '../log/companion';
import { buildTimeline } from '../log/classify';
import { assignPromptUuids, extractNewPrompts } from '../log/grouping';
import { buildSummaryPatch } from '../log/summary';
import { SessionFollower, type TailEmitter } from '../log/tail';

type GetWindow = () => BrowserWindow | null;

let resolveWindow: GetWindow = () => null;

/** Per-open-session state, shared by US2 (companion lazy load) and US3 (tailing). */
export interface OpenSessionState {
  projectId: string;
  sessionId: string;
  projectDir: string;
  mainLogPath: string;
  companionDir: string | null;
  endOffset: number;
  following: boolean;
  // 003 live-follow: the roundtrip a tail delta continues, and how many prompts are known
  // so far (for `promptUuid` tagging + `newPrompts` order continuity across deltas, D9).
  currentPromptUuid: string;
  promptCount: number;
}
export const openSessions = new Map<string, OpenSessionState>();

/** Active tail watchers, keyed by sessionId (US3). */
const followers = new Map<string, SessionFollower>();

/**
 * Tail-event emitter: turns newly-appended Entries into a `session:delta` (new Timeline
 * Items + an incremental SummaryPatch) and forwards new-file / active-change events to the
 * renderer (FR-018, FR-020, FR-004).
 */
const tailEmitter: TailEmitter = {
  delta(sessionId, entries, endOffset, skippedLines) {
    const state = openSessions.get(sessionId);
    // Tag new leaves with their roundtrip, continuing the prompt that may have started in
    // an earlier delta, and surface any newly-appeared real prompts to the side menu (D9).
    const items = assignPromptUuids(
      entries,
      buildTimeline(entries, spilloverContext(state?.companionDir ?? null)),
      state?.currentPromptUuid ?? PREAMBLE_PROMPT_UUID,
    );
    const summaryPatch = buildSummaryPatch(entries, items);
    const newPrompts = extractNewPrompts(entries, state?.promptCount ?? 0);
    if (state) {
      state.endOffset = endOffset;
      if (newPrompts.length) {
        state.promptCount += newPrompts.length;
        state.currentPromptUuid = newPrompts[newPrompts.length - 1].uuid;
      }
    }
    send(IPC.sessionDelta, {
      sessionId,
      items,
      summaryPatch,
      newPrompts: newPrompts.length ? newPrompts : undefined,
      endOffset,
      skippedLines,
    });
  },
  newFile(projectId, session) {
    send(IPC.sessionNewFile, { projectId, session });
  },
  activeChanged(projectId, activeSessionId) {
    send(IPC.projectActiveChanged, { projectId, activeSessionId });
  },
};

function attachFollower(state: OpenSessionState): void {
  if (followers.has(state.sessionId)) return;
  followers.set(
    state.sessionId,
    new SessionFollower(
      {
        projectId: state.projectId,
        sessionId: state.sessionId,
        projectDir: state.projectDir,
        mainLogPath: state.mainLogPath,
        startOffset: state.endOffset,
      },
      tailEmitter,
    ),
  );
}

function detachFollower(sessionId: string): void {
  followers.get(sessionId)?.close();
  followers.delete(sessionId);
}

/** Register a request/response channel. */
function handle<Req, Res>(
  channel: string,
  fn: (req: Req, event: IpcMainInvokeEvent) => Promise<Res> | Res,
): void {
  ipcMain.handle(channel, (event, req) => fn(req as Req, event));
}

/** Push an event payload to the renderer (main → renderer). */
export function send(channel: string, payload: unknown): void {
  const win = resolveWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

/** Resolve a project directory from a renderer-supplied id (path-traversal guarded). */
export function projectDirOf(projectId: string): string | null {
  if (!isSafeId(projectId)) return null;
  return join(getLogRoot(), projectId);
}

function emptySummary(): SessionSummary {
  return {
    skills: [],
    agents: { count: 0, runs: [] },
    toolCalls: { total: 0, byName: {} },
    instructions: { byKind: {} },
    hooks: { successCount: 0, errorCount: 0 },
  };
}

/** Wire every contracted channel. Called once from `main.ts` after `app.whenReady()`. */
export function registerIpcHandlers(getWindow: GetWindow): void {
  resolveWindow = getWindow;

  // --- Always-available: settings + current log root (T013) ------------------
  handle(IPC.logRootGet, () => ({ path: getLogRoot() }));
  handle(IPC.settingsGet, () => getSettings());
  handle(IPC.settingsSet, (req: Partial<Settings>) => setSettings(req));

  // US5: validate + persist a new log root (T059, FR-028).
  handle(IPC.logRootSet, (req: { path: string }) => {
    const error = validateLogRootPath(req.path);
    if (error) return { ok: false as const, error };
    setSettings({ logRoot: req.path });
    return { ok: true as const, path: req.path };
  });

  registerNavigationHandlers();
  registerLazyHandlers();
  registerFollowHandlers();
}

/** US1: projects:list / sessions:list / session:open / session:close (T025). */
function registerNavigationHandlers(): void {
  handle(IPC.projectsList, () => {
    const root = getLogRoot();
    // Surface an empty/missing/unreadable root as an error event for the empty state
    // (FR-031, SC-008), while still returning [] to the caller (US5 T060).
    const error = inspectLogRoot(root);
    if (error) send(IPC.logRootError, { error });
    return { projects: listProjects(root) };
  });

  handle(IPC.sessionsList, (req: { projectId: string }) => {
    const dir = projectDirOf(req.projectId);
    if (!dir) return { sessions: [], activeSessionId: null };
    return listSessions(dir);
  });

  handle(
    IPC.sessionOpen,
    (req: { projectId: string; sessionId: string; follow: boolean }): OpenSessionResult => {
      const dir = projectDirOf(req.projectId);
      if (!dir || !isSafeId(req.sessionId)) {
        return { summary: emptySummary(), items: [], prompts: [], endOffset: 0, skippedLines: 0 };
      }
      const mainLogPath = resolveSessionPath(dir, req.sessionId);
      if (!mainLogPath) {
        return { summary: emptySummary(), items: [], prompts: [], endOffset: 0, skippedLines: 0 };
      }
      const companionDir = companionDirOf(dir, req.sessionId);
      const snapshot = buildSessionSnapshot(mainLogPath, spilloverContext(companionDir));

      const state: OpenSessionState = {
        projectId: req.projectId,
        sessionId: req.sessionId,
        projectDir: dir,
        mainLogPath,
        companionDir,
        endOffset: snapshot.endOffset,
        following: req.follow,
        // Seed the live-follow roundtrip from the snapshot's last prompt (D9). The preamble
        // sentinel doubles as "no real prompt yet", since its uuid IS the sentinel.
        currentPromptUuid: snapshot.prompts.length
          ? snapshot.prompts[snapshot.prompts.length - 1].uuid
          : PREAMBLE_PROMPT_UUID,
        promptCount: snapshot.prompts.length,
      };
      openSessions.set(req.sessionId, state);
      detachFollower(req.sessionId); // drop any stale watcher before (re)attaching
      if (req.follow) attachFollower(state);
      return snapshot;
    },
  );

  // 003: lazily list a session's real prompts for the side-menu accordion (FR-002, D8).
  handle(IPC.sessionPrompts, (req: { projectId: string; sessionId: string }) => {
    const dir = projectDirOf(req.projectId);
    if (!dir || !isSafeId(req.sessionId)) return { prompts: [] };
    const mainLogPath = resolveSessionPath(dir, req.sessionId);
    if (!mainLogPath) return { prompts: [] };
    return { prompts: buildSessionPrompts(mainLogPath) };
  });

  handle(IPC.sessionClose, (req: { sessionId: string }) => {
    detachFollower(req.sessionId);
    openSessions.delete(req.sessionId);
    return { ok: true as const };
  });
}

/** US3: follow:set attaches/detaches the tail watcher, resuming from current EOF (FR-018/019). */
function registerFollowHandlers(): void {
  handle(IPC.followSet, (req: { sessionId: string; enabled: boolean }) => {
    const state = openSessions.get(req.sessionId);
    if (!state) return { ok: true as const };
    state.following = req.enabled;
    if (req.enabled) attachFollower(state);
    else detachFollower(req.sessionId);
    return { ok: true as const };
  });
}

/** US2: lazy load of subagent transcripts + spilled tool results (T036, FR-025). */
function registerLazyHandlers(): void {
  handle(IPC.agentRunLoad, (req: { sessionId: string; agentId: string }) => {
    const state = openSessions.get(req.sessionId);
    if (!state) return { found: false as const };
    const items = loadAgentRunItems(state.companionDir, req.agentId);
    return items ? { found: true as const, items } : { found: false as const };
  });

  handle(IPC.toolResultLoad, (req: { sessionId: string; toolUseId: string }) => {
    const state = openSessions.get(req.sessionId);
    if (!state) return { found: false as const };
    const text = readToolResultSpillover(state.companionDir, req.toolUseId);
    return text !== null ? { found: true as const, text } : { found: false as const };
  });
}

/** A `<id>/` companion directory if it exists (subagent transcripts / spillover). */
export function companionDirOf(projectDir: string, sessionId: string): string | null {
  const dir = join(projectDir, sessionId);
  try {
    return fs.statSync(dir).isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

/** Spillover ids known from the companion `tool-results/` dir (drives spillover markers). */
function spilloverContext(companionDir: string | null): { spilloverIds?: Set<string> } {
  if (!companionDir) return {};
  try {
    const files = fs.readdirSync(join(companionDir, 'tool-results'));
    const ids = new Set(files.filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)));
    return { spilloverIds: ids };
  } catch {
    return {};
  }
}
