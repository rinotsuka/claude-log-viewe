# Claude Log Viewer

A macOS desktop app that reads Claude Code's on-disk session logs
(`~/.claude/projects/`) and renders them for debugging — primarily to see whether
instructions, skills, agents, and hooks **fired**, and secondarily to read the full
context sent to the model.

The main process owns all filesystem reads + JSONL parsing and streams structured data
(and live-tail deltas) to a security-hardened renderer over a typed IPC bridge; the
renderer shows a **Session Summary** above a virtual-scrolled **Firing Timeline** of
collapsible accordions. Subagent transcripts and spilled tool results load lazily.

## Quick start

```bash
npm install
npm run dev        # electron-vite dev server + Electron window (HMR)
```

```bash
npm run test       # Vitest unit + integration (parser, classify, summary, tail, search…)
npm run test:e2e   # Playwright-for-Electron end-to-end (quickstart V1–V6)
npm run build      # production build of main / preload / renderer
npm run package    # electron-builder → unsigned .dmg (first-launch Gatekeeper warning OK)
```

## Architecture

- `electron/` — privileged main process (Node): owns `fs`, JSONL parsing, tailing, IPC.
- `preload/` — the only renderer↔main bridge (`contextBridge` → `window.api`).
- `src/` — sandboxed React renderer (never imports `fs`).
- `shared/types.ts` — single source of truth for the domain + IPC shapes.

See [`specs/001-log-viewer/`](specs/001-log-viewer/) for the spec, plan, data model, IPC
contract, and validation scenarios; [`CONTEXT.md`](CONTEXT.md) for domain vocabulary; and
[`docs/adr/0001-parse-in-main-stream-deltas.md`](docs/adr/0001-parse-in-main-stream-deltas.md)
for the trust-boundary decision.
