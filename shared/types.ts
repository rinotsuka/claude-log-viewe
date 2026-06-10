/**
 * Single source of truth for the domain + IPC message shapes, consumed by the main
 * process, the preload bridge, and the renderer (plan.md Structure Decision).
 *
 * Two layers (data-model.md):
 *   • Log Domain  — parsed verbatim from disk; field names mirror the on-disk JSON.
 *   • View Domain — derived by the tool to drive the UI; names follow CONTEXT.md.
 *
 * Everything here must be JSON-serializable: IPC transport is Electron structured-clone,
 * so no class instances or functions cross the boundary (contracts/ipc-contract.md).
 */

/* ========================================================================== *
 * A. Log Domain (parsed from disk, read-only)
 * ========================================================================== */

/** Discriminator for a main-log line. The parser tolerates unknown values. */
export type EntryType =
  | 'user'
  | 'assistant'
  | 'attachment'
  | 'file-history-snapshot'
  | 'queue-operation'
  | 'ai-title'
  | 'last-prompt'
  | 'other';

/** One line of the main `.jsonl` = one logged event. Entries link via `parentUuid`. */
export interface Entry {
  uuid: string;
  parentUuid: string | null;
  type: EntryType;
  timestamp?: string;
  sessionId?: string;
  cwd?: string;
  gitBranch?: string;
  version?: string;
  userType?: string;
  entrypoint?: string;
  isSidechain?: boolean;
  /** Present when `type` is `user` or `assistant`. */
  message?: Message;
  /** Present when `type` is `attachment`. */
  attachment?: Injection;
  /** On assistant entries: the Skill that drove the turn (FR-016). */
  attributionSkill?: string;
  /** On `ai-title` entries: the derived session title. */
  title?: string;
  /** On subagent-transcript entries: the agent-run join key (D11). */
  agentId?: string;
}

/** A `user` or `assistant` Entry's payload. */
export interface Message {
  role: 'user' | 'assistant';
  content: ContentBlock[] | string;
  model?: string;
  id?: string;
  stop_reason?: string | null;
  usage?: Record<string, unknown>;
}

export type ContentBlock =
  | TextBlock
  | ThinkingBlock
  | ToolUseBlock
  | ToolResultBlock
  | UnknownBlock;

export interface TextBlock {
  type: 'text';
  text: string;
}
export interface ThinkingBlock {
  type: 'thinking';
  thinking: string;
}
export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  /** `Agent` → subagent invocation; `Skill` → skill invocation; else a plain tool. */
  name: string;
  input: Record<string, unknown>;
}
export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string | unknown;
  is_error?: boolean;
  /** The agent-run join key, embedded in an Agent tool_use's result (CONTEXT.md, D11). */
  agentId?: string;
  /** True when the large result was spilled to `tool-results/<tool_use_id>.txt`. */
  externalized?: boolean;
}
export interface UnknownBlock {
  type: string;
  [k: string]: unknown;
}

/** The `attachment` payload — context the harness injected (discriminated on `type`). */
export type Injection =
  | SkillListingInjection
  | ListDeltaInjection
  | NestedMemoryInjection
  | HookInjection
  | GenericInjection;

export interface SkillListingInjection {
  type: 'skill_listing';
  names: string[];
  skillCount: number;
  isInitial?: boolean;
  content?: string;
}
/** `agent_listing_delta` / `mcp_instructions_delta` / `deferred_tools_delta` — list-type. */
export interface ListDeltaInjection {
  type: 'agent_listing_delta' | 'mcp_instructions_delta' | 'deferred_tools_delta';
  addedNames?: string[];
  addedTypes?: string[];
  removedNames?: string[];
  removedTypes?: string[];
  addedBlocks?: string[];
  addedLines?: number;
  isInitial?: boolean;
  content?: string;
  [k: string]: unknown;
}
export interface NestedMemoryInjection {
  type: 'nested_memory' | 'dynamic_skill';
  path?: string;
  displayPath?: string;
  content?: string;
}
export interface HookInjection {
  type: 'hook_success' | 'hook_non_blocking_error' | 'hook_blocking_error';
  hookName?: string;
  hookEvent?: string;
  toolUseID?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  command?: string;
  durationMs?: number;
  content?: string;
}
/** Any other injection kind (todo_reminder, command_permissions, …) — rendered generically. */
export interface GenericInjection {
  type: string;
  content?: string;
  [k: string]: unknown;
}

/* ========================================================================== *
 * Log Domain — file/project/session metadata
 * ========================================================================== */

/** One subdirectory of the Log Root (data-model.md §A; extended in 002). */
export interface Project {
  /** Full encoded directory name; stable key, never truncated (distinguishability). */
  id: string;
  /**
   * Selector primary label = the trailing segment of the true working directory
   * (e.g. `claude-log-viewer`). Always non-empty: derived from `cwd`, else
   * `basename(decodedPath)`, else `id` (deriveFolderName fallback ladder, 002 D3).
   */
  folderName: string;
  /**
   * Full working-directory path for disambiguation (selector tooltip). The true `cwd`
   * recorded in the newest session's head; `null` when it cannot be recovered.
   */
  cwd: string | null;
  /** Human-readable working directory, decoded from `id`. Kept for fallback/compat. */
  decodedPath: string;
  sessionCount: number;
  /** Max session mtime (ms) — for sorting / "active" hints. */
  lastActivityAt: number;
}

/** One Session's file metadata (ipc-contract.md). */
export interface SessionMeta {
  /** Session UUID (the `.jsonl` filename stem). */
  id: string;
  mainLogPath: string;
  /** `<id>/` companion directory if present, else null. */
  companionDir: string | null;
  sizeBytes: number;
  mtimeMs: number;
  /**
   * Side-menu accordion heading: the session's first real user prompt (003), derived from a
   * bounded prefix read at listing time. Null when no real prompt is found in that prefix —
   * the heading then falls back to the uuid.
   */
  title: string | null;
}

/* ========================================================================== *
 * B. View Domain (derived by the tool)
 * ========================================================================== */

/** Filter categories (FR-022). */
export type FiringKind = 'skill' | 'agent' | 'instruction' | 'hook' | 'tool' | 'conversation';

export type HookStatus = 'success' | 'non_blocking_error' | 'blocking_error';

/** A debug-relevant occurrence produced by classify.ts (data-model.md §B). */
export interface Firing {
  kind: FiringKind;
  /** Anchor back to the originating Entry (for "jump to"). */
  sourceEntryUuid: string;
  label: string;
  /** Hooks only — drives error flagging (FR-008) + default collapse (FR-023). */
  status?: HookStatus;
}

/** Marks content fetched on first expand (FR-025). */
export type LazyRef =
  | { kind: 'agentTranscript'; agentId: string }
  | { kind: 'spillover'; toolUseId: string };

/** One render block inside an expanded conversation turn. */
export interface RenderBlock {
  kind: 'thinking' | 'text';
  text: string;
}

/** Kind-specific expanded-body payload for a Timeline Item (all JSON-serializable). */
export type TimelineContent =
  | { kind: 'conversation'; role: 'user' | 'assistant'; skill?: string; blocks: RenderBlock[] }
  | { kind: 'tool'; name: string; input: unknown; result?: ToolResultView | null }
  | {
      kind: 'agent';
      subagentType: string;
      description: string;
      prompt: string;
      status?: string;
      agentId: string;
    }
  | { kind: 'skill'; skillName: string; input?: unknown }
  | { kind: 'instruction'; injectionType: string; content?: string }
  | {
      kind: 'hook';
      hookName: string;
      hookEvent: string;
      status: HookStatus;
      stdout?: string;
      stderr?: string;
      content?: string;
    };

export interface ToolResultView {
  text: string;
  isError: boolean;
  /** True when the real content lives in a spillover file (load lazily). */
  spilled: boolean;
}

/**
 * One row in the Firing Timeline — a chronological, individually-collapsible unit
 * (data-model.md §B). Top-level items are the firings/turns; `children` holds nested
 * rows (list-type injection items; a lazily-loaded subagent transcript).
 */
export interface TimelineItem {
  id: string;
  /** Chronological position (stable ordering key). */
  order: number;
  firingKind: FiringKind;
  /** Collapsed-state summary text. */
  headline: string;
  /** The originating Entry uuid (for navigation). */
  sourceEntryUuid: string;
  timestamp: string | null;
  expandable: boolean;
  /** Starts false (FR-015). Renderer-owned; main always emits false. */
  expanded: boolean;
  content: TimelineContent;
  /** Nested rows: list-injection items, or a loaded agent transcript. */
  children?: TimelineItem[];
  /** Present until the lazy content is loaded on first expand (FR-025). */
  lazy?: LazyRef;
  /** Hooks only — for default-collapse + error flagging. */
  status?: HookStatus;
  /** Lower-cased text used by full-text search (FR-024); main-log text only. */
  searchText?: string;
  /**
   * The originating real-user-prompt uuid of the roundtrip this item belongs to (003,
   * research D5). Items before the first real prompt (the preamble) carry the sentinel
   * `"preamble"`. Optional + backward-compatible: the renderer scopes the Timeline by
   * keeping only items whose `promptUuid` matches the selected prompt (null selection =
   * no filter = whole session). Main always populates it; older payloads simply lack it.
   */
  promptUuid?: string;
}

/** Sentinel `promptUuid` for items that precede the first real user prompt (research D10). */
export const PREAMBLE_PROMPT_UUID = 'preamble';

/** Per-kind firing counts for a prompt/section heading ("what ran", research D6). */
export interface FiringCounts {
  skill: number;
  agent: number;
  tool: number;
  instruction: number;
  hook: number;
}

/**
 * One side-menu prompt child = the originating prompt of a single roundtrip (003,
 * research D5). The session accordion lists these in chronological order; selecting one
 * scopes the Timeline to its roundtrip (`selectedPromptUuid = uuid`).
 */
export interface PromptNavItem {
  /** The originating prompt Entry uuid — the Timeline scope key (= TimelineItem.promptUuid). */
  uuid: string;
  /** Child-heading summary (leading prompt text; image-only/slash get a kind label). */
  summary: string;
  /** Chronological position within the session (0-based). */
  order: number;
  /** Optional: per-kind firing counts of the roundtrip ("what ran", research D6). */
  firingSummary?: FiringCounts;
  /** True for the special preamble child (the init injections before any real prompt, D10). */
  isPreamble?: boolean;
}

/** One subagent invocation, joined via agentId (data-model.md §B, D11). */
export interface AgentRun {
  agentId: string;
  subagentType: string;
  description: string;
  status?: string;
  firstItemId: string;
}

/** The at-a-glance panel above the Timeline (FR-006..009). */
export interface SessionSummary {
  skills: { name: string; turnCount: number; firstItemId: string }[];
  agents: { count: number; runs: AgentRun[] };
  toolCalls: { total: number; byName: Record<string, number>; firstItemId?: string };
  instructions: { byKind: Record<string, number>; firstItemId?: string };
  hooks: { successCount: number; errorCount: number; firstErrorItemId?: string };
}

/** Incremental Summary update carried by a tail delta (data-model.md §D, FR-018). */
export interface SummaryPatch {
  skills: { name: string; turnCountDelta: number; firstItemId: string }[];
  agentRuns: AgentRun[];
  toolCalls: { totalDelta: number; byNameDelta: Record<string, number>; firstItemId?: string };
  instructions: { byKindDelta: Record<string, number>; firstItemId?: string };
  hooks: { successDelta: number; errorDelta: number; firstErrorItemId?: string };
}

/* ========================================================================== *
 * C. Settings + errors
 * ========================================================================== */

export interface Settings {
  logRoot: string;
  followByDefault: boolean;
  theme: 'light' | 'dark';
  fontSize: number;
}

export interface LogRootError {
  kind: 'missing' | 'not_dir' | 'permission' | 'empty';
  message: string;
}

/* ========================================================================== *
 * D. IPC request/response + event payloads (contracts/ipc-contract.md)
 * ========================================================================== */

export interface OpenSessionResult {
  summary: SessionSummary;
  items: TimelineItem[];
  /**
   * The session's real-user prompts in chronological order (003, contracts). Mirrors what
   * `session:prompts` returns; lets the side menu reuse the open session's prompt list for
   * the selected session's children. Each `items` element carries a matching `promptUuid`.
   */
  prompts: PromptNavItem[];
  /** Byte offset of parsed EOF — the tail starting point. */
  endOffset: number;
  /** Count of unparseable lines (FR-027). */
  skippedLines: number;
}

export type SetLogRootResult = { ok: true; path: string } | { ok: false; error: LogRootError };

export type AgentRunResult = { found: true; items: TimelineItem[] } | { found: false };

export type ToolResultResult = { found: true; text: string } | { found: false };

export interface SessionDelta {
  sessionId: string;
  items: TimelineItem[];
  summaryPatch: SummaryPatch;
  /**
   * Real user prompts that first appeared in this tail delta (003, research D9). The
   * renderer appends them to the session's cached prompt list when the session is expanded.
   * New `items` already carry their `promptUuid`.
   */
  newPrompts?: PromptNavItem[];
  endOffset: number;
  skippedLines: number;
}

export interface NewFile {
  projectId: string;
  session: SessionMeta;
}

export interface ActiveChanged {
  projectId: string;
  activeSessionId: string;
}

/** The typed surface the preload exposes as `window.api` (contracts/ipc-contract.md). */
export interface ClaudeLogViewerAPI {
  // request/response
  getLogRoot(): Promise<{ path: string }>;
  setLogRoot(req: { path: string }): Promise<SetLogRootResult>;
  listProjects(): Promise<{ projects: Project[] }>;
  listSessions(req: {
    projectId: string;
  }): Promise<{ sessions: SessionMeta[]; activeSessionId: string | null }>;
  openSession(req: {
    projectId: string;
    sessionId: string;
    follow: boolean;
  }): Promise<OpenSessionResult>;
  /** Lazily list a session's real prompts for the side-menu accordion (003, contracts). */
  listSessionPrompts(req: {
    projectId: string;
    sessionId: string;
  }): Promise<{ prompts: PromptNavItem[] }>;
  closeSession(req: { sessionId: string }): Promise<{ ok: true }>;
  loadAgentRun(req: { sessionId: string; agentId: string }): Promise<AgentRunResult>;
  loadToolResult(req: { sessionId: string; toolUseId: string }): Promise<ToolResultResult>;
  setFollow(req: { sessionId: string; enabled: boolean }): Promise<{ ok: true }>;
  getSettings(): Promise<Settings>;
  setSettings(req: Partial<Settings>): Promise<Settings>;

  // events → return an unsubscribe fn
  onSessionDelta(cb: (p: SessionDelta) => void): () => void;
  onSessionNewFile(cb: (p: NewFile) => void): () => void;
  onActiveChanged(cb: (p: ActiveChanged) => void): () => void;
  onLogRootError(cb: (p: { error: LogRootError }) => void): () => void;
}

/** Channel-name constants shared by main + preload (avoids stringly-typed drift). */
export const IPC = {
  logRootGet: 'logRoot:get',
  logRootSet: 'logRoot:set',
  projectsList: 'projects:list',
  sessionsList: 'sessions:list',
  sessionOpen: 'session:open',
  sessionPrompts: 'session:prompts',
  sessionClose: 'session:close',
  agentRunLoad: 'agentRun:load',
  toolResultLoad: 'toolResult:load',
  followSet: 'follow:set',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  // events
  sessionDelta: 'session:delta',
  sessionNewFile: 'session:newFile',
  projectActiveChanged: 'project:activeChanged',
  logRootError: 'logRoot:error',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];

declare global {
  interface Window {
    api: ClaudeLogViewerAPI;
  }
}
