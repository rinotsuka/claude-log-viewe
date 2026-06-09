# Implementation Plan: Claude Log Viewer

**Branch**: `001-log-viewer` | **Date**: 2026-06-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-log-viewer/spec.md`

## Summary

A macOS desktop app that reads Claude Code's on-disk session logs (`~/.claude/projects/`)
and renders them for debugging — primarily answering "did my instructions / skills / agents
/ hooks actually fire?", and secondarily letting the developer read the full context sent to
the model. Delivery is an **Electron + React + TypeScript** app where the **main process owns
all filesystem reads and JSONL parsing** and streams structured data (and live-tail deltas) to
a security-hardened renderer over IPC; the renderer presents a **Session Summary** panel above
a **virtual-scrolled Firing Timeline** of collapsible accordions. Subagent transcripts and
externalized tool results are **lazy-loaded** on expand. This approach is fixed by
[CONTEXT.md](../../CONTEXT.md) and [ADR 0001](../../docs/adr/0001-parse-in-main-stream-deltas.md);
this plan resolves the remaining library-level choices and lays out the structure.

## Technical Context

**Language/Version**: TypeScript 5.x; Node.js (Electron 33+ bundled runtime) for the main
process; React 18+ for the renderer.

**Primary Dependencies**: Electron (shell + main process), React + React DOM (renderer UI),
electron-vite (build/dev for main/preload/renderer), `@tanstack/react-virtual` (timeline
virtualization with dynamic row heights), `chokidar` (project-directory new-session watching),
`electron-store` (settings persistence), Zustand (renderer state: selection, follow, filters,
search). Node built-ins (`fs`, `path`, `readline`/manual buffering) handle JSONL parsing and
byte-offset tailing — no parser dependency.

**Storage**: Read-only filesystem (the Claude Code log tree — never written). Settings persist
as JSON in Electron's `userData` directory via electron-store.

**Testing**: Vitest for unit tests (JSONL parser, partial-line tolerance, summary aggregation,
agentId agent-run join, injection classification); Playwright-for-Electron for integration/E2E
(open session, expand accordions, live-follow append, settings persistence across restart).

**Target Platform**: macOS (single-user, single-machine, local). Single-architecture build is
acceptable; universal binaries and code-signing/notarization are out of scope for v1 (an
unsigned build with a first-launch security warning is acceptable).

**Project Type**: Desktop application (Electron two-process: main + renderer, with a preload
bridge).

**Performance Goals**: Summary + initial timeline view within **3 s** for a session on the
order of tens of thousands of entries (SC-004); a newly-appended entry visible within **2 s**
of being written while following (SC-005); smooth scrolling at scale via virtualization
(render only visible rows). Typical observed session ≈ 19k entries; design headroom for tens of
thousands.

**Constraints**: Renderer runs with `contextIsolation: true` / `nodeIntegration: false` and
**never touches `fs`** — all disk access is in the main process, exposed through a typed
`contextBridge` API (ADR 0001). Read-only; offline-capable; live-tail reads only
newly-appended bytes (no full re-parse); spillover and subagent transcripts lazy-loaded; must
tolerate a malformed/partial final log line without crashing.

**Scale/Scope**: One Log Root → many Projects → many Sessions; sessions up to ~tens of
thousands of Entries; companion data per session (subagent transcripts + spilled tool
results). ~5 primary surfaces: left navigation (project + session selector + settings entry),
Session Summary, Firing Timeline, Settings, and empty/error states.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

The project constitution at `.specify/memory/constitution.md` is an **unratified template**
(all placeholder principles) — it defines no concrete, enforceable gates. The Constitution
Check therefore passes vacuously: there are **no constitutional violations** to justify, and
the Complexity Tracking table below is intentionally empty.

In the absence of a ratified constitution, the design still adopts the project's own
documented guardrails as de-facto gates, all satisfied by this plan:

- **Security model (ADR 0001)**: `contextIsolation` on, `nodeIntegration` off, renderer never
  touches `fs`; all reads via main-process IPC. — Satisfied by the process split below.
- **Read-only**: the tool only reads logs, never writes/deletes log files. — Satisfied
  (writes are limited to the settings store in `userData`).
- **Responsiveness at scale**: parse-in-main + delta tailing + lazy loading + virtual scroll. —
  Satisfied by the architecture and performance goals above.

_Re-evaluation after Phase 1 design: still PASS — no new violations introduced; see
[research.md](./research.md) for the rationale behind each library choice._

> If a real constitution is later ratified via `/speckit-constitution`, re-run this gate.

## Project Structure

### Documentation (this feature)

```text
specs/001-log-viewer/
├── plan.md              # This file (/speckit-plan output)
├── research.md          # Phase 0: decisions + rationale (this run)
├── data-model.md        # Phase 1: log domain + view domain entities (this run)
├── quickstart.md        # Phase 1: runnable validation scenarios (this run)
├── contracts/           # Phase 1: IPC + settings + on-disk read contracts (this run)
│   └── ipc-contract.md
├── checklists/
│   └── requirements.md  # Spec quality checklist (already present)
└── tasks.md             # Phase 2: /speckit-tasks output (NOT created here)
```

### Source Code (repository root)

```text
electron/                     # Main process (Node) — owns all fs + parsing (ADR 0001)
├── main.ts                   # App lifecycle, BrowserWindow, hardened webPreferences, wiring
├── ipc/
│   └── handlers.ts           # Registers ipcMain channels (see contracts/ipc-contract.md)
├── log/
│   ├── logRoot.ts            # Enumerate Projects from the Log Root; empty/error states
│   ├── sessions.ts           # Enumerate Sessions; resolve Active (most-recently-modified)
│   ├── parser.ts             # JSONL → Entry[]; buffers incomplete trailing line
│   ├── tail.ts               # Byte-offset append reads; chokidar new-session-file watch
│   ├── companion.ts          # Lazy loaders: subagents/<id>.jsonl, tool-results/<id>.txt
│   ├── classify.ts           # Entry/Injection → Firing/TimelineItem classification
│   ├── agentRun.ts           # Join Agent tool_use ↔ Subagent Transcript via agentId
│   └── summary.ts            # Aggregate Firings → SessionSummary counts
└── settings/
    └── store.ts              # electron-store schema (log root, follow, theme, font size)

preload/
└── index.ts                  # contextBridge: expose typed window.api over IPC

src/                          # Renderer (React) — never imports fs
├── main.tsx                  # React entry
├── app/
│   ├── App.tsx               # Shell layout (left menu + main pane)
│   └── views.tsx             # Summary+Timeline view, Settings view, Empty/Error states
├── components/
│   ├── LeftMenu.tsx          # Project selector + Session list (active marked) + Settings entry
│   ├── SessionSummary.tsx    # Count chips; click → jump to first occurrence
│   ├── FiringTimeline.tsx    # Virtualized accordion column
│   ├── rows/                 # One renderer per firing kind (skill, agent, injection, tool, turn)
│   ├── FilterBar.tsx         # Category filters + expand-all/collapse-all + search box
│   └── Settings.tsx          # Log root, follow default, theme, font size
├── state/
│   ├── sessionStore.ts       # Loaded items, summary, expansion, delta application
│   ├── selectionStore.ts     # Project/session selection + follow (auto vs manual)
│   └── settingsStore.ts      # Mirrors persisted settings
├── ipc/
│   └── client.ts             # Typed wrappers over window.api + event subscriptions
└── search/
    └── search.ts             # Full-text search over already-loaded main-log text

shared/
└── types.ts                  # Domain + IPC message types shared by main/preload/renderer

tests/
├── unit/                     # parser, partial-line, summary, agentRun join, classify
├── integration/              # IPC round-trips, tailing deltas, new-file detection
└── e2e/                      # Playwright-Electron: open/expand/follow/settings-persist
```

**Structure Decision**: Two-process Electron layout that mirrors ADR 0001's trust boundary.
`electron/` is the privileged, filesystem-owning main process; `src/` is the sandboxed React
renderer; `preload/` is the only bridge between them; `shared/types.ts` is the single source of
truth for the domain and IPC message shapes consumed on both sides. `log/` is deliberately
decomposed into small, individually unit-testable modules (parsing, tailing, classification,
agent-join, summary) because those are the correctness-critical, highest-value test targets and
they must stay pure/Node-only so they can run under Vitest without Electron.

## Complexity Tracking

> No constitutional violations to justify (constitution is an unratified template). Table
> intentionally empty.

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --------- | ---------- | ------------------------------------ |
| —         | —          | —                                    |
