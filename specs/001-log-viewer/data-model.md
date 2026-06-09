# Phase 1 Data Model: Claude Log Viewer

**Branch**: `001-log-viewer` | **Date**: 2026-06-08 | **Plan**: [plan.md](./plan.md)

Two layers: the **Log Domain** (entities parsed verbatim from disk — read-only, schema fixed by
Claude Code) and the **View Domain** (entities the tool _derives_ to drive the UI). Field names
in the Log Domain mirror the on-disk JSON; View Domain names follow CONTEXT.md's vocabulary.
Terminology and the canonical definitions are authoritative in
[CONTEXT.md](../../CONTEXT.md); this file adds fields, relationships, validation, and state
transitions. All types live in `shared/types.ts`.

---

## A. Log Domain (parsed from disk, read-only)

### Log Root

The directory holding all logged Projects.

- `path: string` — absolute; defaults to `~/.claude/projects/`, user-overridable (FR-028).
- **Relationships**: contains many **Project** (one per subdirectory).
- **Validation**: must exist, be a directory, and be readable; otherwise the app surfaces an
  empty/error state (FR-031, SC-008) rather than failing.

### Project

One subdirectory of the Log Root, named after the URL-encoded absolute working-directory path.

- `id: string` — the encoded directory name (e.g. `-Users-foo-product-bar`); stable key.
- `decodedPath: string` — human-readable working directory for display.
- `sessionCount: number` — number of `*.jsonl` session files.
- `lastActivityAt: number` — max session mtime (for sorting / "active" hints).
- **Relationships**: belongs to one Log Root; contains many **Session**.
- **Validation**: two similarly-named encoded projects MUST remain distinguishable in the
  selector (edge case) — `id` is the full encoded name, never truncated.

### Session

One Claude Code conversation: a `<session-uuid>.jsonl` main log, optionally with a sibling
`<session-uuid>/` companion directory.

- `id: string` — the session UUID (filename stem).
- `mainLogPath: string` — absolute path to `<id>.jsonl`.
- `companionDir: string | null` — `<id>/` if present, else `null` (companion may be absent —
  edge case).
- `sizeBytes: number`, `mtimeMs: number` — from `stat`; `mtimeMs` drives Active resolution.
- `title: string | null` — derived from an `ai-title` entry if present.
- **Relationships**: belongs to one Project; contains many **Entry**; may reference many
  **Subagent Transcript** and **Tool Result Spillover** via the companion directory.
- **Validation**: a Session with only a main log and no companion directory MUST display
  normally (FR edge case).

### Entry

One line of the main `.jsonl` = one logged event. Entries link into a tree via `parentUuid`.

- `uuid: string` — unique id.
- `parentUuid: string | null` — parent link (root entries are `null`).
- `type: 'user' | 'assistant' | 'attachment' | 'file-history-snapshot' | 'queue-operation' |
'ai-title' | 'last-prompt'` — discriminator (observed set; parser tolerates unknown values
  by classifying them as `other`).
- `timestamp: string` (ISO), `sessionId: string`, `cwd`, `gitBranch`, `version`,
  `userType`, `entrypoint`, `isSidechain` — envelope metadata (present on message entries).
- `message?: Message` — present when `type` is `user` or `assistant`.
- `attachment?: Injection` — present when `type` is `attachment`.
- `attributionSkill?: string` — on assistant entries: the Skill that drove the turn (FR-016).
- **Relationships**: parent/child via `parentUuid`; a `user` entry may carry `tool_result`
  blocks that reference a preceding `assistant` entry's `tool_use` by `tool_use_id`.
- **Validation**: a line that fails to `JSON.parse` is **skipped and counted**, never thrown
  (FR-027). A partial trailing line is buffered until completed (D7).

### Message

A `user` or `assistant` Entry's payload.

- `role: 'user' | 'assistant'`.
- `content: ContentBlock[]` — ordered blocks.
- `model?`, `usage?`, `id?`, `stop_reason?` — assistant metadata when present.

### Content Block _(discriminated union on `type`)_

- `text` → `{ type:'text', text:string }`
- `thinking` → `{ type:'thinking', thinking:string }` — the model's reasoning (FR-013).
- `tool_use` → `{ type:'tool_use', id:string, name:string, input:object }` — a tool call;
  `name:'Agent'` denotes a subagent invocation, `name:'Skill'` a skill invocation.
- `tool_result` → `{ type:'tool_result', tool_use_id:string, content:..., is_error?:boolean }`
  — result of a prior `tool_use`; large results may be **spilled** to a companion file.

### Injection _(the `attachment` payload; discriminated union on `attachment.type`)_

Context the harness inserted (not user-typed). Observed kinds and the fields the UI needs:

- `skill_listing` → `{ names:string[], skillCount:number, isInitial:boolean, content }` —
  list-type; expands to one row per skill (FR-014).
- `agent_listing_delta` → available subagent types; list-type (FR-014).
- `mcp_instructions_delta` → MCP server instructions; list-type (FR-014).
- `deferred_tools_delta` → deferred/lazy tool listing; list-type (FR-014).
- `nested_memory` → injected CLAUDE.md / instructions content.
- `dynamic_skill` → a dynamically-surfaced skill.
- `hook_success` → `{ hookName, hookEvent, toolUseID, stdout, content }` — **successful** hook
  (high-volume; collapsed/hidden by default — FR-023).
- `hook_non_blocking_error`, `hook_blocking_error` → **hook errors**, flagged distinctly
  (FR-008).
- `todo_reminder`, `command_permissions`, … → other harness injections.
- **Validation**: unknown `attachment.type` is rendered generically, never dropped.

### Subagent Transcript

A standalone `subagents/agent-<agentId>.jsonl` inside the companion directory — one subagent's
full transcript (same Entry schema plus `agentId`). Does **not** appear inline in the main log.

- `agentId: string` — join key; also names the file.
- `entries: Entry[]` — parsed lazily on expand (FR-025).
- **Validation**: file may be absent → the Agent Run shows "transcript unavailable" (edge case).

### Tool Result Spillover

A `tool-results/<tool-use-id>.txt` in the companion directory holding a large tool result
externalized from the main log.

- `toolUseId: string` — matches the originating `tool_use` id.
- `text: string` — loaded lazily on expand (FR-025).

---

## B. View Domain (derived by the tool)

### Active Session _(derived)_

The most-recently-modified Session in the selected Project (FR-004).

- Computed as `argmax(session.mtimeMs)`; recomputed as mtimes change while following.
- The viewer auto-selects + live-tails + marks it **unless** the user has a manual selection
  (FR-005, FR-021).

### Firing _(derived classification)_

A debug-relevant occurrence the tool highlights. Produced by `classify.ts` from Entries.

- `kind: 'skill' | 'agent' | 'instruction' | 'hook' | 'tool' | 'conversation'` — the filter
  categories (FR-022).
- `sourceEntryUuid: string` — anchor back to the originating Entry (for "jump to" — FR-009).
- `label: string`, plus kind-specific detail (skill name, agent type, hook name + status,
  tool name, injection kind).
- For hooks: `status: 'success' | 'non_blocking_error' | 'blocking_error'` — drives error
  flagging (FR-008) and default-collapse of successes (FR-023).

### Timeline Item _(derived; the accordion unit)_

One row in the Firing Timeline — a chronological, individually-collapsible unit (FR-010/011).

- `id: string`, `order: number` (chronological position), `firingKind` (as above).
- `headline: string` — collapsed-state summary text.
- `expandable: boolean`, `expanded: boolean` (starts `false` — FR-015).
- `children?: TimelineItem[]` — e.g. list-type Injection → one child row per listed item
  (FR-014); an assistant turn → reasoning / text / tool-call children (FR-013).
- `lazy?: { kind:'agentTranscript', agentId } | { kind:'spillover', toolUseId }` — marks
  content fetched on first expand (FR-025).
- **Relationships**: built 1:1/1:N from Entries; references the originating Entry for
  navigation; an `agent` item links to its Subagent Transcript via `agentId` (FR-017).

### Agent Run _(derived join)_

One subagent invocation = the main-log `Agent` `tool_use` (carrying `subagent_type`,
`description`, `prompt`) + its tool_result + the matching **Subagent Transcript**.

- `agentId: string` — the verified 1:1 join key (CONTEXT.md, research D11).
- `subagentType: string`, `description: string`, `status` (from tool_result), `transcript?` —
  lazy-loaded.
- **Validation**: missing transcript → render metadata + "transcript unavailable" (edge case).

### Session Summary _(derived aggregate)_

The at-a-glance panel above the Timeline (FR-006/007/008).

- `skills: { name:string, turnCount:number, firstItemId:string }[]` — turn counts via
  `attributionSkill` (FR-007).
- `agents: { count:number, runs: { agentId, subagentType, firstItemId }[] }`.
- `toolCalls: { total:number, byName: Record<string,number> }`.
- `instructions: { byKind: Record<string,number> }` — injected instruction types/counts.
- `hooks: { successCount:number, errorCount:number, firstErrorItemId?:string }` — errors
  flagged distinctly (FR-008).
- Every summary item carries the `firstItemId` of its first Timeline occurrence so a click
  jumps there in one action (FR-009, SC-002).

---

## C. Application State & Settings

### Settings _(persisted — electron-store)_

- `logRoot: string` (default `~/.claude/projects/`), `followByDefault: boolean` (default
  `true`), `theme: 'light' | 'dark'`, `fontSize: number`.
- **Validation/Persistence**: persisted in `userData`; survives restart (FR-030, SC-007);
  invalid `logRoot` → empty/error state, value still saved so the user can correct it.

### Selection & Follow State _(renderer, ephemeral)_

- `selectedProjectId: string | null`.
- `selectedSessionId: string | null`.
- `selectionMode: 'auto-follow' | 'manual'` — `auto-follow` tracks the Active Session; a manual
  pick switches to `manual` and pins it (FR-005, FR-021).
- `liveFollowEnabled: boolean` — initialized from `followByDefault`; toggleable (FR-018/019).

### Filter & Search State _(renderer, ephemeral)_

- `categoryFilters: Record<FiringKind, boolean>` (FR-022); successful hooks hidden by default
  (FR-023).
- `searchQuery: string`, `matches: { itemId, offset }[]` — over already-loaded main-log text
  only (FR-024; subagent-transcript search out of scope for v1).

---

## D. Streaming / Delta Model

- **Initial load**: `session:open` returns a snapshot — parsed Timeline Items + Session Summary
  for the whole main log (lazy content excluded).
- **Tail delta**: while following, the main process reads only newly-appended bytes, parses the
  new complete Entries, and pushes a `session:delta` with the new Timeline Items; the renderer
  appends them and updates Summary counts incrementally (FR-018, SC-005).
- **New session file**: a `session:newFile` event adds a Session to the list (FR-020).
- **Active change**: a `project:activeChanged` event updates which Session is marked Active;
  the renderer follows it only in `auto-follow` mode (FR-021).

## E. State Transitions

**Session selection / follow**

```
auto-follow ──user picks a session──▶ manual (pinned; ignores activeChanged)
manual ──user clicks "follow active"──▶ auto-follow (jumps to Active Session)
auto-follow ──activeChanged event──▶ auto-follow (re-points to new Active Session)
manual ──activeChanged event──▶ manual (NO jump — FR-021)
```

**Live follow toggle**

```
following ──toggle off──▶ paused (tail watcher detached; existing view stays)
paused ──toggle on──▶ following (re-attach tail from current EOF offset)
```

**Accordion expansion**

```
collapsed ──expand, has lazy──▶ loading ──content arrives──▶ expanded
collapsed ──expand, no lazy──▶ expanded
expanded ──collapse──▶ collapsed
(expand-all / collapse-all apply the transition across all items — FR-015)
```

## Entity → Requirement traceability

| Entity                              | Key requirements               |
| ----------------------------------- | ------------------------------ |
| Log Root / Project / Session        | FR-001..005, FR-028, FR-031    |
| Entry / Message / Content Block     | FR-010..013, FR-027            |
| Injection                           | FR-014, FR-008, FR-023         |
| Skill Attribution                   | FR-016                         |
| Subagent Transcript / Agent Run     | FR-017, FR-025                 |
| Tool Result Spillover               | FR-025                         |
| Firing / Timeline Item              | FR-010, FR-011, FR-015, FR-022 |
| Session Summary                     | FR-006..009                    |
| Active Session / Selection / Follow | FR-004, FR-005, FR-018..021    |
| Filter & Search                     | FR-022, FR-023, FR-024         |
| Settings                            | FR-028..031                    |
| Delta model                         | FR-018, FR-020, FR-026         |
