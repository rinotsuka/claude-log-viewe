# 返答言語

ユーザーへの返答は、常に日本語で行うこと（このプロジェクトでの恒久指示）。

<!-- SPECKIT START -->
For technologies, project structure, shell commands, and other important context,
read the current implementation plan: specs/001-log-viewer/plan.md

Supporting design artifacts (Spec Kit, feature 001-log-viewer):
- specs/001-log-viewer/spec.md — feature specification (what & why)
- specs/001-log-viewer/research.md — Phase 0 decisions + rationale (Electron, React/TS,
  parse-in-main + delta tailing, virtual scroll, electron-builder unsigned)
- specs/001-log-viewer/data-model.md — log domain + view domain entities
- specs/001-log-viewer/contracts/ipc-contract.md — renderer↔main IPC API (the trust boundary)
- specs/001-log-viewer/quickstart.md — run + end-to-end validation scenarios

Project-wide context lives in CONTEXT.md (domain vocabulary) and
docs/adr/0001-parse-in-main-stream-deltas.md (architecture decision).
<!-- SPECKIT END -->
