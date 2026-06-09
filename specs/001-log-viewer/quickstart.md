# Quickstart & Validation: Claude Log Viewer

**Branch**: `001-log-viewer` | **Date**: 2026-06-08 | **Plan**: [plan.md](./plan.md)

A run/validation guide that proves the feature works end-to-end. Entities are defined in
[data-model.md](./data-model.md); the API surface is in
[contracts/ipc-contract.md](./contracts/ipc-contract.md). This file does not contain
implementation code — only how to run, and what to observe.

## Prerequisites

- macOS, Node.js 20+ and npm.
- Real Claude Code logs under `~/.claude/projects/` (any prior Claude Code usage). For
  deterministic checks, a fixtures tree (below) is used by the automated tests.

## Setup & run (dev)

```bash
npm install
npm run dev        # electron-vite dev server + Electron window with HMR
```

Expected: the app launches; the left menu lists one entry per subdirectory of
`~/.claude/projects/`; selecting a project lists its sessions with the most-recently-modified
one marked Active and auto-opened (follow on by default).

## Build (unsigned package)

```bash
npm run build      # electron-vite production build
npm run package    # electron-builder → unsigned .app/.dmg (first-launch Gatekeeper warning OK)
```

## Run the tests

```bash
npm run test          # Vitest unit tests (parser, partial-line, classify, agent join, summary)
npm run test:e2e      # Playwright-for-Electron integration/E2E
```

---

## Validation scenarios

Each maps to a user story / acceptance scenario and the success criteria it proves.

### V1 — "What fired?" at a glance (US1 · SC-001, SC-002)

1. Open a session known to have used a skill and a subagent.
2. **Observe** the Session Summary shows: each skill's name + turn count (from
   `attributionSkill`), agent run count, tool-call counts, injected instruction kinds, and a
   hook count with errors flagged distinctly (red/highlighted).
3. Click a summary chip → the Timeline scrolls to that item's first occurrence (one action).

- **Pass**: every skill/agent/hook-error is identifiable within ~10 s without scrolling raw log.

### V2 — Inspect full content (US2 · SC-003)

1. In the Timeline, expand an assistant turn → its **thinking**, text, and tool calls are
   readable.
2. Expand a `skill_listing` (or `agent_listing_delta`) injection → it expands to **one
   collapsible row per listed item**.
3. Expand an Agent run → the subagent's full transcript loads **on demand** (lazy).
4. Expand a tool call whose result spilled to a file → the full result loads **on demand**.
5. Use **collapse all** → every accordion returns to collapsed; **expand all** does the inverse.

- **Pass**: "an agent ran" → reading its transcript takes at most two actions.

### V3 — Live following (US3 · SC-005)

1. With follow on (default), append a new entry line to the active session `.jsonl`.
2. **Observe** the new firing/message appears within ~2 s **without** manual reload
   (`session:delta`).
3. Create a brand-new `<uuid>.jsonl` in the project → it appears in the session list
   (`session:newFile`).
4. Manually select a different (older) session, then make another session newer → the viewer
   does **not** jump away from your manual selection (FR-021).

- **Pass**: appended entries surface live; manual selection is never overridden.

### V4 — Filter & search (US4 · SC-006)

1. Toggle category filters (skills, agents, instructions, hooks, tools, conversation) → only
   selected categories show.
2. **Observe** successful hook events are collapsed/hidden by default (high-volume noise).
3. Search a term present in loaded main-log text → matches are surfaced and jumpable.

- **Pass**: the timeline can be restricted and a specific mention found without manual scanning.

### V5 — Custom log location & persistence (US5 · SC-007)

1. Settings → change the log root to a different valid directory → project list repopulates.
2. Change theme, font size, and default follow; restart the app.
3. **Observe** all settings (log root, follow default, theme, font size) are preserved
   (`settings:get`).

- **Pass**: after restart the viewer reads the new location with no reconfiguration.

### V6 — Robustness / edge cases (SC-004, SC-008)

1. **Large session** (~tens of thousands of entries): Summary + initial Timeline appear within
   ~3 s; scrolling stays smooth (virtualization).
2. **Partial final line**: open a session whose last line is truncated → it renders the rest;
   no crash (`skippedLines ≥ 1`).
3. **No companion directory**: a session with only a main log displays normally; lazy loads
   resolve to "unavailable" where applicable.
4. **Missing transcript**: an Agent run whose `subagents/agent-<id>.jsonl` is absent shows
   metadata + "transcript unavailable".
5. **Empty / unreadable log root**: shows an informative empty/error state, not a silent
   failure.

- **Pass**: no session in the library crashes the viewer.

## Test fixtures (for deterministic automated checks)

A `tests/fixtures/` log tree containing: a session using a skill (`attributionSkill` set) and a
subagent (companion `subagents/agent-<id>.jsonl`); a session with a spilled
`tool-results/<id>.txt`; a session with a truncated final line; a session with no companion
directory; an Agent tool_use whose transcript file is intentionally missing; and an empty
project directory. These back the contract-test checklist in
[contracts/ipc-contract.md](./contracts/ipc-contract.md).

## Traceability

| Scenario | Stories    | Success Criteria | Key FRs                     |
| -------- | ---------- | ---------------- | --------------------------- |
| V1       | US1        | SC-001, SC-002   | FR-006..009, FR-016         |
| V2       | US2        | SC-003           | FR-013..015, FR-017, FR-025 |
| V3       | US3        | SC-005           | FR-018..021                 |
| V4       | US4        | SC-006           | FR-022..024                 |
| V5       | US5        | SC-007           | FR-028..030                 |
| V6       | Edge cases | SC-004, SC-008   | FR-026, FR-027, FR-031      |
