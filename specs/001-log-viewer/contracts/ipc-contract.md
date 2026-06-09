# Contract: Renderer ↔ Main IPC API

**Branch**: `001-log-viewer` | **Date**: 2026-06-08 | **Plan**: [plan.md](./plan.md)

This is the app's primary interface contract. Per [ADR 0001](../../../docs/adr/0001-parse-in-main-stream-deltas.md),
the renderer never touches `fs`; **everything** flows through this typed API, exposed by the
preload via `contextBridge` as `window.api`. Two interaction styles:

- **Request/Response** — renderer → main `ipcRenderer.invoke(channel, req)` → `Promise<res>`.
- **Events (push)** — main → renderer `webContents.send(channel, payload)`; renderer subscribes
  via `window.api.on<Event>(cb)` and receives an unsubscribe function.

Type names below reference [data-model.md](../data-model.md); concrete TypeScript lives in
`shared/types.ts`. Field shapes are normative; transport is Electron IPC (structured-clone, so
payloads must be JSON-serializable — no class instances/functions).

---

## Security invariants (contract-level)

1. `BrowserWindow` is created with `contextIsolation: true`, `nodeIntegration: false`,
   `sandbox: true`. The renderer has **no** `fs`/`require`.
2. The preload exposes **only** the channels listed here — no generic "invoke arbitrary
   channel" escape hatch.
3. All paths returned to the renderer are strings for display/keys; the renderer never passes a
   path back to read files except the validated `logRoot` set by the user in Settings.
4. The API is **read-only** w.r.t. logs. The only writes are Settings (`settings:set`).

---

## Request/Response channels

### `logRoot:get`

- **Req**: `{}`
- **Res**: `{ path: string }`

### `logRoot:set`

- **Req**: `{ path: string }`
- **Res**: `{ ok: true, path: string } | { ok: false, error: LogRootError }`
- **Notes**: validates existence/dir/readable; on success the project list should be
  re-fetched. (FR-028) `LogRootError = { kind: 'missing'|'not_dir'|'permission'|'empty', message: string }`.

### `projects:list`

- **Req**: `{}`
- **Res**: `{ projects: Project[] }` — `Project = { id, decodedPath, sessionCount, lastActivityAt }`
- **Notes**: empty/unreadable root → `{ projects: [] }` plus a `logRoot:error` event (FR-002,
  FR-031). `id` is the full encoded name so near-identical projects stay distinct (edge case).

### `sessions:list`

- **Req**: `{ projectId: string }`
- **Res**: `{ sessions: SessionMeta[], activeSessionId: string | null }`
- `SessionMeta = { id, mainLogPath, companionDir: string|null, sizeBytes, mtimeMs, title: string|null }`
- **Notes**: `activeSessionId` = most-recently-modified (FR-003, FR-004).

### `session:open`

- **Req**: `{ projectId: string, sessionId: string, follow: boolean }`
- **Res**: `{ summary: SessionSummary, items: TimelineItem[], endOffset: number, skippedLines: number }`
- **Notes**: parses the whole main log into Timeline Items + Summary (lazy content excluded).
  `endOffset` = byte offset of parsed EOF (the tail starting point). `skippedLines` counts
  unparseable lines (FR-027). If `follow` is true the main process begins tailing and may emit
  `session:delta` events. (FR-006..016, FR-010..012)

### `session:close`

- **Req**: `{ sessionId: string }`
- **Res**: `{ ok: true }`
- **Notes**: detaches any tail watcher for that session.

### `agentRun:load` _(lazy — FR-025)_

- **Req**: `{ sessionId: string, agentId: string }`
- **Res**: `{ found: true, items: TimelineItem[] } | { found: false }`
- **Notes**: reads `subagents/agent-<agentId>.jsonl` on demand and returns its transcript as
  Timeline Items; `found:false` → render "transcript unavailable" (edge case, FR-017).

### `toolResult:load` _(lazy — FR-025)_

- **Req**: `{ sessionId: string, toolUseId: string }`
- **Res**: `{ found: true, text: string } | { found: false }`
- **Notes**: reads `tool-results/<toolUseId>.txt` on demand.

### `follow:set`

- **Req**: `{ sessionId: string, enabled: boolean }`
- **Res**: `{ ok: true }`
- **Notes**: turns live-tailing for the open session off/on; re-attach resumes from current EOF
  (FR-018, FR-019). Does **not** change `selectionMode`.

### `settings:get`

- **Req**: `{}`
- **Res**: `Settings` — `{ logRoot, followByDefault, theme, fontSize }` (FR-029, FR-030).

### `settings:set`

- **Req**: `Partial<Settings>`
- **Res**: `Settings` (the merged, persisted result).
- **Notes**: persisted via electron-store; survives restart (FR-030, SC-007).

---

## Event channels (main → renderer)

### `session:delta`

- **Payload**: `{ sessionId: string, items: TimelineItem[], summaryPatch: SummaryPatch, endOffset: number, skippedLines: number }`
- **When**: new bytes appended to a followed session; carries only the newly-parsed Items and
  an incremental Summary update. Renderer appends + updates counts (FR-018, SC-005).

### `session:newFile`

- **Payload**: `{ projectId: string, session: SessionMeta }`
- **When**: a brand-new session file appears in the watched project (FR-020).

### `project:activeChanged`

- **Payload**: `{ projectId: string, activeSessionId: string }`
- **When**: the most-recently-modified session changes. Renderer re-points **only** in
  `auto-follow` mode; in `manual` mode it updates the "active" marker but does not jump
  (FR-004, FR-021).

### `logRoot:error`

- **Payload**: `{ error: LogRootError }`
- **When**: the configured log root becomes empty/missing/unreadable; drives the empty/error
  state (FR-031, SC-008).

---

## `window.api` surface (preload contextBridge)

```ts
interface ClaudeLogViewerAPI {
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
```

## Contract test checklist (drives `tests/integration`)

- [ ] `projects:list` on a valid root returns one Project per subdirectory, full encoded `id`.
- [ ] `projects:list` on empty/missing/permission-denied root → `[]` + `logRoot:error` event.
- [ ] `sessions:list` marks the most-recently-modified session as `activeSessionId`.
- [ ] `session:open` returns a Summary whose counts match the underlying log (skills by
      `attributionSkill`, agents, tool calls, instruction kinds, hook success/error).
- [ ] `session:open` with a truncated final line returns `skippedLines ≥ 1` and does **not**
      reject.
- [ ] `session:open` on a session with no companion directory succeeds; lazy loads return
      `found:false` appropriately.
- [ ] Appending bytes to a followed session emits `session:delta` with only the new Items.
- [ ] Creating a new `.jsonl` in the project emits `session:newFile`.
- [ ] `agentRun:load` returns transcript Items for a present `agentId`, `found:false` when the
      file is absent.
- [ ] `settings:set` then restart → `settings:get` returns the persisted values.
- [ ] Renderer has no `fs`/`require`; only the channels above are reachable.
