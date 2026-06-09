# Phase 0 Research: Claude Log Viewer

**Branch**: `001-log-viewer` | **Date**: 2026-06-08 | **Plan**: [plan.md](./plan.md)

The foundational technology decisions (Electron, React/TS, parse-in-main + delta tailing,
virtual scroll, unsigned electron-builder packaging) were settled during the grilling session
and are recorded in [CONTEXT.md](../../CONTEXT.md) and
[ADR 0001](../../docs/adr/0001-parse-in-main-stream-deltas.md). This document consolidates those,
resolves the remaining **library-level** choices, and verifies the on-disk log format that the
parser depends on. No `NEEDS CLARIFICATION` markers remain after this phase.

## Log-format verification (precondition for the data model)

Verified against the two real sessions under
`~/.claude/projects/-Users-nakayamakatsunori-product-rinotsuka-claude-log-viewer/`:

- **Entry `type` values observed**: `assistant`, `user`, `queue-operation`,
  `attachment`, `file-history-snapshot`, `ai-title`, `last-prompt` — matches CONTEXT.md.
- **Content block `type` values observed**: `text`, `thinking`, `tool_use` (and `tool_result`
  inside `user` entries) — matches CONTEXT.md.
- **`attributionSkill`** present on assistant entries with real values
  (`grill-with-docs`, `speckit-specify`, `speckit-git-feature`) — confirms the "did a skill
  fire?" signal (FR-016).
- **Injection (`attachment.type`) values observed**: `hook_success`, `todo_reminder`,
  `command_permissions`, `skill_listing`, `nested_memory`, `mcp_instructions_delta`,
  `deferred_tools_delta`, `agent_listing_delta` — matches CONTEXT.md; `skill_listing` carries
  `names`/`skillCount`; `hook_success` carries `hookName`/`hookEvent`/`toolUseID`/`stdout`.
- **`agentId`** is present on subagent-side records and is the documented exact-1:1 join key
  between an `Agent` tool_use (main log) and its `subagents/agent-<agentId>.jsonl` transcript.
  _Note_: neither verification session had a companion `subagents/`/`tool-results/` directory,
  so the agent-run join and spillover loaders must be **resilient to an absent companion
  directory** (covered by the "no companion directory" edge case and FR-025); the join
  mechanics rely on the previously-verified format documented in CONTEXT.md.

**Decision**: Treat the CONTEXT.md domain model as the authoritative schema; the parser maps
raw JSONL onto it. **Alternatives considered**: deriving the schema fresh from logs only —
rejected because companion-dir cases aren't present in the local sample and CONTEXT.md already
captures the verified shape.

## Decisions

### D1 — Application shell: Electron

- **Decision**: Electron (Chromium renderer + Node main process).
- **Rationale**: Pre-decided in CONTEXT.md. Gives a Node-capable main process for unrestricted
  local filesystem access + tailing, a full web rendering stack for the accordion/virtualized
  UI, and a clean two-process trust boundary that ADR 0001 depends on.
- **Alternatives considered**: Tauri (smaller binary, but Rust backend raises the cost of the
  JSONL/tailing/aggregation logic and the team's stack is TS); native Swift/SwiftUI (best
  footprint, but throws away web-UI velocity and TS domain code) — both rejected.

### D2 — UI layer: React + TypeScript

- **Decision**: React 18+ with TypeScript across main, preload, and renderer.
- **Rationale**: Pre-decided. Component model fits the nested-accordion timeline; one language
  end-to-end lets `shared/types.ts` be the single source of truth for domain + IPC shapes.
- **Alternatives considered**: Svelte/Solid (fine technically, smaller ecosystem fit here);
  vanilla — rejected (accordion/virtualization state is non-trivial).

### D3 — Build/dev tooling: electron-vite

- **Decision**: `electron-vite` for dev server + production build of main/preload/renderer.
- **Rationale**: Purpose-built for Electron + Vite + React/TS; handles the three build targets
  and HMR with minimal config; pairs naturally with electron-builder for packaging.
- **Alternatives considered**: Webpack + Electron Forge (heavier config); hand-rolled Vite +
  scripts (reinvents what electron-vite standardizes) — rejected.

### D4 — Process architecture: parse-in-main, stream deltas (ADR 0001)

- **Decision**: Main process owns all `fs` reads + JSONL parsing; renderer receives structured
  data over IPC and never imports `fs`. Live-tail reads only newly-appended bytes and pushes
  **delta Entries**. Spillover + subagent transcripts are lazy-loaded.
- **Rationale**: Recorded in ADR 0001 — only shape that stays responsive for ~19k-entry
  sessions and keeps live-tailing cheap, while preserving Electron's security model.
- **Alternatives considered**: `nodeIntegration: true` reads from the renderer — rejected
  (breaks security model; synchronous 19k-line parse freezes the UI thread).

### D5 — Timeline virtualization: @tanstack/react-virtual

- **Decision**: `@tanstack/react-virtual` for the Firing Timeline.
- **Rationale**: Headless, supports **dynamic/variable row measurement** — essential because
  accordion rows change height on expand/collapse — and renders only visible rows, satisfying
  the smooth-scroll-at-tens-of-thousands goal (SC-004, FR-026).
- **Alternatives considered**: `react-window` (fixed/simple variable sizes; dynamic measurement
  is awkward for expandable rows); `react-virtuoso` (capable, heavier/more opinionated) —
  rejected in favor of the headless primitive.

### D6 — Live tailing + new-session detection

- **Decision**: Tail the active session by tracking a **byte offset** and reading only appended
  bytes on change (Node `fs`), buffering any incomplete trailing line. Watch the selected
  **project directory** with `chokidar` to detect newly-created session files (FR-020).
- **Rationale**: Byte-offset append reads avoid re-parsing the whole file (ADR 0001); chokidar
  smooths over macOS FSEvents quirks for reliable add/change events.
- **Alternatives considered**: re-reading the whole file on each change (rejected — defeats the
  delta design); raw `fs.watch` only (works but chokidar is more reliable for new-file events
  across macOS) — partially rejected.

### D7 — JSONL parsing + partial-line tolerance

- **Decision**: Split incoming bytes on newlines, `JSON.parse` each complete line, and **hold
  any trailing partial line in a buffer** until its newline arrives; a line that fails to parse
  is skipped (and counted) rather than throwing.
- **Rationale**: Directly satisfies FR-027 / SC-008 (a truncated final line — common during
  live writes — must not crash the view). No third-party parser needed.
- **Alternatives considered**: a streaming JSONL library — rejected (built-ins suffice and keep
  the partial-line semantics explicit and testable).

### D8 — Settings persistence: electron-store

- **Decision**: `electron-store` persisting JSON in `userData` for log root, default
  live-follow, theme, and font size.
- **Rationale**: Idiomatic Electron persistence with schema + defaults + atomic writes;
  survives restarts (FR-030, SC-007) without hand-rolling file IO.
- **Alternatives considered**: hand-written JSON file (more boilerplate, must handle
  atomicity); OS keychain/`localStorage` (wrong fit — not secrets, must be readable by main) —
  rejected.

### D9 — Renderer state management: Zustand

- **Decision**: Zustand stores for session content/expansion, project+session selection +
  follow mode, and mirrored settings.
- **Rationale**: Minimal boilerplate, fast selective re-renders (important when applying tail
  deltas to a large list), and easy to drive from IPC event callbacks.
- **Alternatives considered**: Redux Toolkit (heavier for this scope); raw Context (re-render
  churn on large lists) — rejected.

### D10 — Testing: Vitest + Playwright-for-Electron

- **Decision**: Vitest for pure-logic unit tests (parser, partial-line, classify, agentId
  join, summary aggregation); Playwright-for-Electron for integration/E2E (open session, expand
  accordions, live-follow append visible, settings persist across restart).
- **Rationale**: The `log/` modules are pure Node and are the correctness-critical surface —
  fast Vitest coverage there; Playwright drives the real Electron app for the user-story flows
  and acceptance scenarios.
- **Alternatives considered**: Jest (slower TS/ESM story than Vitest); Spectron (deprecated) —
  rejected.

### D11 — Agent-run reconstruction via agentId

- **Decision**: Join the main-log `Agent` tool_use (and its tool_result) to
  `subagents/agent-<agentId>.jsonl` using `agentId`; render the transcript lazily on expand;
  show a clear "transcript unavailable" state when the file is absent.
- **Rationale**: `agentId` is the verified exact 1:1 link (CONTEXT.md); satisfies FR-017 and
  the "agent referenced but transcript missing" edge case.
- **Alternatives considered**: matching by timestamp/description (ambiguous, lossy) — rejected.

### D12 — Packaging: electron-builder, unsigned, single-arch

- **Decision**: `electron-builder` producing an unsigned macOS `.app`/`.dmg`, single
  architecture.
- **Rationale**: Matches the v1 scope — code-signing/notarization and universal binaries are
  explicitly out of scope; a first-launch Gatekeeper warning is acceptable.
- **Alternatives considered**: signed + notarized build (out of scope for v1); Electron Forge
  packaging (electron-vite + electron-builder is the leaner pairing) — rejected for v1.

## Resolved unknowns summary

| Topic                      | Resolution                                      |
| -------------------------- | ----------------------------------------------- |
| App shell                  | Electron (D1)                                   |
| UI + language              | React + TypeScript (D2)                         |
| Build tooling              | electron-vite (D3)                              |
| Process split / data flow  | Parse-in-main + IPC deltas, ADR 0001 (D4)       |
| Virtualization library     | @tanstack/react-virtual (D5)                    |
| Live tail + new-file watch | Byte-offset append reads + chokidar (D6)        |
| Partial-line tolerance     | Buffer trailing line; skip+count bad lines (D7) |
| Settings persistence       | electron-store in userData (D8)                 |
| Renderer state             | Zustand (D9)                                    |
| Testing                    | Vitest + Playwright-for-Electron (D10)          |
| Agent-run join             | agentId 1:1, lazy transcript load (D11)         |
| Packaging                  | electron-builder, unsigned, single-arch (D12)   |

All `NEEDS CLARIFICATION` resolved → proceed to Phase 1.

## Implementation notes (recorded during Phase 3 build, T069)

Concretizations made while implementing; they refine — not contradict — the decisions above.

- **Timeline item model is flat, not turn-nested.** Skills, Agents, Injections, and tool calls
  are emitted as **top-level sibling** Timeline Items (an assistant turn carries only its
  reasoning/text blocks; its tool calls follow as adjacent top-level items). This matches
  CONTEXT.md's "top-level accordion units are the things that fired/ran … tool calls" and makes
  every firing independently **filterable (FR-022)**, **jumpable in one action (SC-002)**, and
  reachable as an Agent Run in **≤ 2 actions (SC-003)** — stronger than nesting tool calls
  under turns. List-type Injections still expand to one **child** row per listed item (FR-014).
- **`agentId` representation.** The Agent-run join key is read from the `agentId` field on the
  `tool_result` block that answers the `Agent` `tool_use` (the verified 1:1 link, D11); the
  transcript file is `subagents/agent-<agentId>.jsonl`. A missing file → "transcript
  unavailable".
- **Spillover signal.** A tool result is treated as spilled when the originating `tool_use` id
  has a `tool-results/<id>.txt` companion file (discovered in the main process and passed to
  the pure classifier), or when the inline `tool_result` is flagged `externalized: true`. The
  full text loads lazily via `toolResult:load`.
- **Test seams.** `CLV_LOG_ROOT` (override the enumerated log root) and `CLV_USER_DATA`
  (isolate persisted settings) env vars let the Playwright E2E drive the built app against a
  throwaway fixture tree; both are unset — and therefore inert — in production.
