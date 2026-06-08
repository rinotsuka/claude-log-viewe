---
description: "Task list for Claude Log Viewer implementation"
---

# Tasks: Claude Log Viewer

**Input**: Design documents from `/specs/001-log-viewer/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/ipc-contract.md, quickstart.md

**Tests**: INCLUDED. The plan (Testing section), research (D10), and `contracts/ipc-contract.md` (contract-test checklist) explicitly request Vitest unit tests + Playwright-for-Electron integration/E2E. Test tasks are therefore part of each story.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1–US5); omitted for Setup/Foundational/Polish
- Exact file paths are included in every task

## Path Conventions

Two-process Electron layout from plan.md (mirrors ADR 0001's trust boundary):

- `electron/` — main process (Node, owns all `fs` + JSONL parsing)
- `preload/` — the only renderer↔main bridge (contextBridge)
- `src/` — React renderer (never imports `fs`)
- `shared/` — `types.ts`, single source of truth for domain + IPC shapes
- `tests/` — `unit/`, `integration/`, `e2e/`, `fixtures/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization, toolchain, and directory structure per plan.md

- [ ] T001 Create the two-process directory structure at repo root (`electron/ipc/`, `electron/log/`, `electron/settings/`, `preload/`, `src/app/`, `src/components/rows/`, `src/state/`, `src/ipc/`, `src/search/`, `shared/`, `tests/unit/`, `tests/integration/`, `tests/e2e/`, `tests/fixtures/`) per plan.md Project Structure
- [ ] T002 Initialize the npm project and install runtime deps in `package.json`: `electron`, `react`, `react-dom`, `@tanstack/react-virtual`, `chokidar`, `electron-store`, `zustand`
- [ ] T003 Install dev deps in `package.json`: `electron-vite`, `typescript`, `vitest`, `playwright`, `@playwright/test`, `@types/react`, `@types/react-dom`, `@types/node`, plus eslint + prettier; add `dev`/`build`/`package`/`test`/`test:e2e` scripts matching quickstart.md
- [ ] T004 [P] Configure `electron.vite.config.ts` with the three build targets (main → `electron/main.ts`, preload → `preload/index.ts`, renderer → `src/main.tsx`)
- [ ] T005 [P] Configure `tsconfig.json` (TypeScript 5.x, strict) plus per-target configs, with a path alias so `shared/types.ts` resolves from main, preload, and renderer
- [ ] T006 [P] Configure ESLint + Prettier in `.eslintrc.cjs` / `.prettierrc`, including a rule/boundary that forbids importing `fs`/`node:fs` from `src/**` (renderer security invariant, ADR 0001)
- [ ] T007 [P] Configure `vitest.config.ts` (Node environment for `electron/log/**` pure-logic tests) and a Playwright-for-Electron config in `playwright.config.ts`
- [ ] T008 [P] Create the deterministic fixtures tree under `tests/fixtures/` per quickstart.md: a session with `attributionSkill` set + companion `subagents/agent-<id>.jsonl`; a session with a spilled `tool-results/<id>.txt`; a session with a truncated final line; a session with no companion directory; an Agent `tool_use` whose transcript file is intentionally missing; and an empty project directory

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The trust boundary, shared types, parser, and app shell that every user story builds on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T009 Define all domain + IPC types in `shared/types.ts` (single source of truth) from data-model.md and ipc-contract.md: Log Domain (`Project`, `SessionMeta`, `Entry`, `Message`, `ContentBlock` union, `Injection` union), View Domain (`Firing`, `FiringKind`, `TimelineItem`, `AgentRun`, `SessionSummary`, `SummaryPatch`), `Settings`, `LogRootError`, and every request/response + event payload type (`OpenSessionResult`, `SessionDelta`, `NewFile`, `ActiveChanged`, `SetLogRootResult`, `AgentRunResult`, `ToolResultResult`)
- [ ] T010 Implement the settings store in `electron/settings/store.ts` using electron-store: schema + defaults (`logRoot` → `~/.claude/projects/`, `followByDefault: true`, `theme`, `fontSize`), persisted in `userData` (data-model.md §C, D8)
- [ ] T011 Implement `electron/main.ts`: app lifecycle + `BrowserWindow` with hardened `webPreferences` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), load the renderer, and wire the IPC handler registration (security invariants 1, ipc-contract.md)
- [ ] T012 Implement `preload/index.ts` `contextBridge` exposing `window.api` with the exact `ClaudeLogViewerAPI` surface from ipc-contract.md (request/response methods + `on*` event subscriptions returning unsubscribe fns) — no generic invoke escape hatch
- [ ] T013 Implement the IPC registration scaffold in `electron/ipc/handlers.ts` (a typed `ipcMain.handle` registrar keyed by channel name) and wire the always-available channels `logRoot:get`, `settings:get`, `settings:set` to `electron/settings/store.ts`
- [ ] T014 Implement the renderer IPC client in `src/ipc/client.ts`: typed wrappers over `window.api` request/response calls plus event-subscription helpers, all typed against `shared/types.ts`
- [ ] T015 [P] Implement the JSONL parser + partial-line tolerance in `electron/log/parser.ts`: split bytes on newlines, `JSON.parse` each complete line into `Entry`, **buffer the incomplete trailing line**, and skip+count unparseable lines (return `skippedLines`) — never throw (D7, FR-027)
- [ ] T016 [P] Implement the renderer shell in `src/main.tsx` and `src/app/App.tsx` (left-menu + main-pane layout) and bootstrap the Zustand stores, applying `theme`/`fontSize` from settings

**Checkpoint**: Foundation ready — the app launches with a hardened window, types/parser exist, settings persist; user stories can now begin.

---

## Phase 3: User Story 1 - See at a glance what fired (Priority: P1) 🎯 MVP

**Goal**: Open the most-recently-active session for a project and show a Summary panel of skills fired, agents run, tool calls, instructions injected, and hook errors — each clickable to jump to its first timeline occurrence.

**Independent Test**: Open a known session that used a skill and a subagent; confirm the Summary lists the skill name + turn count, the agent run count, tool-call counts, injected instruction kinds, and a hook-error count, all matching the underlying log; click a chip and the timeline scrolls to the first occurrence.

### Tests for User Story 1

- [ ] T017 [P] [US1] Unit tests in `tests/unit/classify.test.ts` for `classify.ts` (Entry/Injection → `Firing` kind mapping incl. hook `status`) and in `tests/unit/summary.test.ts` for `summary.ts` (counts for skills via `attributionSkill`, agents, tool calls, instruction kinds, hook success/error) against `tests/fixtures/`
- [ ] T018 [P] [US1] Integration test in `tests/integration/projects-sessions.test.ts`: `projects:list` returns one Project per subdirectory with full encoded `id`; `sessions:list` marks the most-recently-modified session as `activeSessionId` (ipc-contract.md checklist)
- [ ] T019 [P] [US1] Integration test in `tests/integration/session-open.test.ts`: `session:open` returns a `SessionSummary` whose counts match the underlying log and `items` for the timeline (ipc-contract.md checklist)

### Implementation for User Story 1

- [ ] T020 [P] [US1] Implement `electron/log/logRoot.ts`: enumerate Projects from the log root (decode `id` → `decodedPath`, `sessionCount`, `lastActivityAt`), returning `[]` for empty/missing/unreadable roots (FR-002, FR-031)
- [ ] T021 [P] [US1] Implement `electron/log/sessions.ts`: enumerate `*.jsonl` sessions for a project into `SessionMeta` and resolve `activeSessionId = argmax(mtimeMs)` (FR-003, FR-004)
- [ ] T022 [P] [US1] Implement `electron/log/classify.ts`: map parsed Entries/Injections into `Firing`s with `kind` (skill/agent/instruction/hook/tool/conversation), `sourceEntryUuid`, label, and hook `status` (data-model.md §B, FR-011, FR-016)
- [ ] T023 [US1] Implement `electron/log/summary.ts`: aggregate `Firing`s into `SessionSummary` (skill turn counts, agent runs, tool-call totals/byName, instruction byKind, hook success/error counts) with each item's `firstItemId` for jump-to (depends on T022; FR-006..009)
- [ ] T024 [US1] Build `TimelineItem[]` (collapsed accordion units, `order`, `headline`, `expandable`, `expanded:false`) from Entries/Firings in `electron/log/classify.ts` (or a small builder it exports) (FR-010, FR-012, FR-015)
- [ ] T025 [US1] Implement the `projects:list`, `sessions:list`, `session:open`, and `session:close` handlers in `electron/ipc/handlers.ts` wiring T020–T024 (`session:open` returns `{ summary, items, endOffset, skippedLines }`) (ipc-contract.md)
- [ ] T026 [P] [US1] Implement `src/state/selectionStore.ts` (Zustand): `selectedProjectId`, `selectedSessionId`, `selectionMode` (`auto-follow` default) (data-model.md §C)
- [ ] T027 [P] [US1] Implement `src/state/sessionStore.ts` (Zustand): loaded `items`, `summary`, expansion map, plus actions to set them from `session:open` (data-model.md §C)
- [ ] T028 [US1] Implement `src/components/LeftMenu.tsx`: project selector + session list (active session marked) + Settings entry point, wired to the IPC client (FR-001, FR-003)
- [ ] T029 [US1] Implement `src/components/FiringTimeline.tsx`: `@tanstack/react-virtual` virtualized column of collapsed accordion rows with dynamic row measurement, exposing scroll-to-item by id (FR-010, FR-026, SC-004)
- [ ] T030 [US1] Implement `src/components/SessionSummary.tsx`: count chips per category with hook errors flagged distinctly; clicking a chip calls the timeline's scroll-to-`firstItemId` (FR-006..009, SC-002)
- [ ] T031 [US1] Implement `src/app/views.tsx`: the Summary-above-Timeline view plus the empty/error state, and wire project/session selection → `session:open` → stores → render (FR-031)

**Checkpoint**: User Story 1 is fully functional — selecting a project auto-opens the active session and shows an accurate, clickable Summary above a scrollable collapsed timeline. **This is the MVP.**

---

## Phase 4: User Story 2 - Inspect the full content behind any firing (Priority: P1)

**Goal**: Expand any timeline item to read its full content — assistant reasoning/text/tool calls, list-type injections as per-item rows, lazily-loaded subagent transcripts, and lazily-loaded spilled tool results — with expand-all/collapse-all.

**Independent Test**: Expand a skill firing, an injection, a tool call, and an agent run; each reveals its full underlying content, list-type injections expand to one row per listed item, and the agent transcript + spilled tool result load on demand.

### Tests for User Story 2

- [ ] T032 [P] [US2] Unit test in `tests/unit/agentRun.test.ts` for `agentRun.ts`: the `Agent` tool_use ↔ `subagents/agent-<agentId>.jsonl` join via `agentId`, including the missing-transcript case (FR-017, D11)
- [ ] T033 [P] [US2] Integration test in `tests/integration/lazy-load.test.ts`: `agentRun:load` returns transcript Items for a present `agentId` and `found:false` when absent; `toolResult:load` returns spilled text or `found:false`; a session with no companion directory still opens (ipc-contract.md checklist)

### Implementation for User Story 2

- [ ] T034 [P] [US2] Implement `electron/log/companion.ts`: lazy readers for `subagents/agent-<id>.jsonl` and `tool-results/<id>.txt`, resilient to an absent companion directory (FR-025, edge cases)
- [ ] T035 [US2] Implement `electron/log/agentRun.ts`: join the main-log `Agent` tool_use (+ tool_result metadata) to its Subagent Transcript via `agentId`, parsing the transcript into `TimelineItem[]` on demand (depends on T034, FR-017)
- [ ] T036 [US2] Implement the `agentRun:load` and `toolResult:load` handlers in `electron/ipc/handlers.ts` (return `{found:true,...}` / `{found:false}`) (ipc-contract.md, FR-025)
- [ ] T037 [US2] Extend timeline-item building (`electron/log/classify.ts`) to attach `children` for assistant turns (reasoning/text/tool-call rows) and `lazy` markers (`agentTranscript` / `spillover`) (FR-013, FR-014, FR-025)
- [ ] T038 [P] [US2] Implement per-kind row renderers in `src/components/rows/` (skill, agent, injection, tool, turn) rendering collapsed headline + expanded content (FR-011, FR-013)
- [ ] T039 [US2] Implement list-type injection expansion (skill_listing / agent_listing_delta / mcp_instructions_delta / deferred_tools_delta) into one collapsible child row per listed item in the injection row renderer (FR-014)
- [ ] T040 [US2] Wire lazy expansion in `src/state/sessionStore.ts` + `src/ipc/client.ts`: on first expand of a `lazy` item call `loadAgentRun`/`loadToolResult`, cache the result, and render "transcript unavailable"/"result unavailable" on `found:false` (FR-025, edge cases)
- [ ] T041 [US2] Add expand-all / collapse-all controls (in `src/components/FilterBar.tsx`, surfaced in `views.tsx`) toggling every accordion's expansion state (FR-015)

**Checkpoint**: User Stories 1 AND 2 work — the developer can go from "what fired" to reading the full content behind any firing, including lazily-loaded transcripts and spillover.

---

## Phase 5: User Story 3 - Watch a running session live (Priority: P2)

**Goal**: With live-follow on by default, newly-appended entries appear without reload, new session files are detected, the active session is auto-selected/marked, and a manual selection is never overridden.

**Independent Test**: With follow on, append new entries to the active session file and confirm they appear without reload; create a new session file and confirm it joins the list; manually select an older session and confirm a newer active session does not steal focus.

### Tests for User Story 3

- [ ] T042 [P] [US3] Unit test in `tests/unit/tail.test.ts` for `tail.ts`: byte-offset append reads return only newly-appended complete Entries and buffer an incomplete trailing line (D6, D7)
- [ ] T043 [P] [US3] Integration test in `tests/integration/live-follow.test.ts`: appending bytes to a followed session emits `session:delta` with only new Items; creating a new `.jsonl` emits `session:newFile` (ipc-contract.md checklist, FR-018, FR-020)

### Implementation for User Story 3

- [ ] T044 [US3] Implement `electron/log/tail.ts`: track a byte offset per followed session, read only appended bytes on change via `electron/log/parser.ts`, and watch the selected project directory with `chokidar` for new/changed session files (D6)
- [ ] T045 [US3] Emit `session:delta` (new `TimelineItem[]` + `SummaryPatch` + `endOffset` + `skippedLines`) from the tail watcher via `webContents.send` in `electron/ipc/handlers.ts` (FR-018, SC-005)
- [ ] T046 [US3] Emit `session:newFile` and `project:activeChanged` events from the chokidar project watcher in `electron/ipc/handlers.ts` (FR-020, FR-004)
- [ ] T047 [US3] Implement the `follow:set` handler (attach/detach tailing, resume from current EOF; does not change `selectionMode`) in `electron/ipc/handlers.ts` (FR-018, FR-019)
- [ ] T048 [US3] Wire `onSessionDelta`/`onSessionNewFile`/`onActiveChanged` subscriptions in `src/ipc/client.ts` (FR-018, FR-020)
- [ ] T049 [US3] Apply tail deltas incrementally in `src/state/sessionStore.ts`: append new Items and patch Summary counts without re-parsing (FR-018, SC-005)
- [ ] T050 [US3] Implement follow/selection logic in `src/state/selectionStore.ts`: `liveFollowEnabled` (from `followByDefault`), `auto-follow`↔`manual` transitions, follow `project:activeChanged` only in `auto-follow`, and add new files to the session list (FR-005, FR-021, data-model.md §E)
- [ ] T051 [US3] Add the live-follow toggle + "follow active" control to `src/components/LeftMenu.tsx` (or `views.tsx`) and mark the active session, calling `setFollow` (FR-019)

**Checkpoint**: Live following works end-to-end; manual selections are respected.

---

## Phase 6: User Story 4 - Find specific things and cut through noise (Priority: P2)

**Goal**: Restrict the timeline to chosen categories, keep successful-hook noise collapsed/hidden by default, and full-text search the already-loaded main-log text with jump-to-match.

**Independent Test**: Toggle category filters and confirm only those categories show; confirm successful hooks are hidden by default; run a text search and confirm matches are reachable.

### Tests for User Story 4

- [ ] T052 [P] [US4] Unit test in `tests/unit/search.test.ts` for `search.ts`: full-text matching over already-loaded main-log text returns jumpable `{itemId, offset}` matches (FR-024)

### Implementation for User Story 4

- [ ] T053 [P] [US4] Implement `src/search/search.ts`: full-text search over already-loaded main-log text only (subagent transcripts out of scope), returning ordered `{itemId, offset}` matches (FR-024)
- [ ] T054 [US4] Add filter + search state to `src/state/sessionStore.ts`: `categoryFilters` (successful hooks hidden by default) and `searchQuery`/`matches` (FR-022, FR-023)
- [ ] T055 [US4] Implement `src/components/FilterBar.tsx`: per-category toggles (skills, agents, instructions, hooks, tools, conversation) + search box, alongside the expand/collapse-all controls from T041 (FR-022)
- [ ] T056 [US4] Apply category filtering + default successful-hook collapse in `src/components/FiringTimeline.tsx` so only selected categories render (FR-022, FR-023)
- [ ] T057 [US4] Wire search matches to timeline navigation: highlight and scroll-to-match using the existing scroll-to-item-by-id from `FiringTimeline.tsx` (FR-024, SC-006)

**Checkpoint**: Large sessions can be filtered and searched without manual scanning.

---

## Phase 7: User Story 5 - Point the viewer at a custom log location (Priority: P3)

**Goal**: Change the log root in Settings (with validation + empty/error state) and configure follow default, theme, and font size — all persisted across restarts.

**Independent Test**: Change the log root to a different valid directory and confirm the project list repopulates; change theme/font/follow, restart, and confirm everything is preserved.

### Tests for User Story 5

- [ ] T058 [P] [US5] Integration test in `tests/integration/settings-persist.test.ts`: `settings:set` then restart → `settings:get` returns the persisted values; `logRoot:set` on an invalid path returns the typed `LogRootError` (ipc-contract.md checklist, FR-030, SC-007)

### Implementation for User Story 5

- [ ] T059 [US5] Implement the `logRoot:set` handler in `electron/ipc/handlers.ts`: validate existence/dir/readable, persist via `electron/settings/store.ts`, and return `{ok:true,path}` / `{ok:false,error:LogRootError}` (FR-028)
- [ ] T060 [US5] Emit the `logRoot:error` event when the configured root becomes empty/missing/unreadable in `electron/ipc/handlers.ts` and subscribe via `onLogRootError` in `src/ipc/client.ts` (FR-031, SC-008)
- [ ] T061 [P] [US5] Implement `src/state/settingsStore.ts` (Zustand) mirroring persisted `Settings`, loaded via `getSettings` (data-model.md §C)
- [ ] T062 [US5] Implement `src/components/Settings.tsx`: edit log root, default live-follow, theme, and font size, calling `setSettings`/`setLogRoot` and re-fetching the project list on a successful log-root change (FR-028, FR-029)
- [ ] T063 [US5] Apply theme + font-size settings live in `src/app/App.tsx` and persist via `setSettings` (FR-029)
- [ ] T064 [US5] Surface the empty/error state in `src/app/views.tsx` driven by `logRoot:error` while keeping the invalid value saved so the user can correct it (FR-031, data-model.md §C)

**Checkpoint**: All five user stories are independently functional.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Packaging, performance validation, and end-to-end verification across stories

- [ ] T065 [P] Add a renderer-isolation integration test in `tests/integration/security.test.ts` asserting the renderer has no `fs`/`require` and only the contracted channels are reachable (ipc-contract.md security invariants)
- [ ] T066 [P] Add Playwright-for-Electron E2E in `tests/e2e/` covering the quickstart scenarios V1–V6 (open/summary, expand+lazy, live append, filter+search, settings persistence, partial-line robustness)
- [ ] T067 Performance check: verify Summary + initial timeline render within 3 s and smooth scrolling for a ~tens-of-thousands-entry fixture (SC-004, FR-026)
- [ ] T068 Configure `electron-builder` for an unsigned single-arch macOS `.app`/`.dmg` and verify `npm run package` per quickstart.md (D12)
- [ ] T069 Run the full quickstart.md validation pass (V1–V6) and fix any gaps; update CONTEXT.md / ADR 0001 if any design detail changed during implementation

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately.
- **Foundational (Phase 2)**: Depends on Setup. **BLOCKS all user stories.**
- **User Stories (Phases 3–7)**: All depend on Foundational. US1 should land first (MVP). US2–US5 can then proceed in priority order or in parallel by different developers.
- **Polish (Phase 8)**: Depends on the desired user stories being complete.

### User Story Dependencies

- **US1 (P1)**: Depends only on Foundational. Establishes navigation, `session:open`, the Summary, and the collapsed timeline.
- **US2 (P1)**: Depends on Foundational; builds on US1's timeline (extends item-building and adds row renderers + lazy loaders). Independently testable.
- **US3 (P2)**: Depends on Foundational; reuses US1's `session:open`/store. The tail/delta path is additive and independently testable.
- **US4 (P2)**: Depends on Foundational; filters/searches US1's loaded items. The expand/collapse-all control it shares lives in US2's `FilterBar.tsx` (T041) — sequence US4 after T041 or stub the control.
- **US5 (P3)**: Depends on Foundational (settings store + `settings:*` channels). Mostly independent; adds `logRoot:set`/error + Settings UI.

### Within Each User Story

- Tests (where included) should be written and FAIL before implementation.
- Main-process log modules (`logRoot`/`sessions`/`classify`/`summary`/`companion`/`agentRun`/`tail`) before the IPC handlers that wire them.
- IPC handlers before the renderer components that call them.
- Stores before the components that consume them.

### Parallel Opportunities

- Setup: T004–T008 are all `[P]`.
- Foundational: T015 (parser) and T016 (shell) are `[P]`; T009 (types) must precede the rest.
- US1: T017–T019 (tests) `[P]`; T020–T022 (`logRoot`/`sessions`/`classify`) `[P]`; T026–T027 (stores) `[P]`.
- US2: T032–T033 (tests) `[P]`; T034 (companion) and T038 (row renderers) `[P]`.
- US3: T042–T043 (tests) `[P]`.
- US4: T052 (test) and T053 (search) `[P]`.
- US5: T058 (test) and T061 (store) `[P]`.
- Across teams: once Foundational is done, US1→US5 can be staffed in parallel.

---

## Parallel Example: User Story 1

```bash
# Tests for US1 together:
Task: "Unit tests for classify.ts + summary.ts in tests/unit/classify.test.ts, tests/unit/summary.test.ts"
Task: "Integration test projects:list/sessions:list in tests/integration/projects-sessions.test.ts"
Task: "Integration test session:open summary+items in tests/integration/session-open.test.ts"

# Main-process log modules for US1 together:
Task: "Implement electron/log/logRoot.ts"
Task: "Implement electron/log/sessions.ts"
Task: "Implement electron/log/classify.ts"

# Renderer stores for US1 together:
Task: "Implement src/state/selectionStore.ts"
Task: "Implement src/state/sessionStore.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup.
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories).
3. Complete Phase 3: User Story 1.
4. **STOP and VALIDATE**: run quickstart V1 — open a session, confirm the Summary matches the log and chips jump to the timeline.
5. Demo the MVP.

### Incremental Delivery

1. Setup + Foundational → foundation ready.
2. US1 → validate (V1) → demo (**MVP**: "what fired?").
3. US2 → validate (V2) → demo (inspect full content).
4. US3 → validate (V3) → demo (live following).
5. US4 → validate (V4) → demo (filter + search).
6. US5 → validate (V5) → demo (custom log root + persistence).
7. Polish (V6, packaging) → ship.

### Parallel Team Strategy

After Foundational completes: Dev A takes US1 (then US2, since US2 extends US1's timeline), Dev B takes US3, Dev C takes US4 (after T041) and US5. Each story is independently testable against `tests/fixtures/`.

---

## Notes

- `[P]` = different files, no dependencies on incomplete tasks.
- `[Story]` label maps each task to a user story for traceability; Setup/Foundational/Polish carry no story label.
- Every task names an exact file path under the plan.md structure.
- The renderer (`src/**`) must never import `fs` — all disk access goes through `electron/**` via the IPC contract (ADR 0001).
- Commit after each task or logical group; stop at any checkpoint to validate a story independently.
