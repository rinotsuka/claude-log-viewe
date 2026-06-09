# 返答言語

ユーザーへの返答は、常に日本語で行うこと（このプロジェクトでの恒久指示）。

<!-- SPECKIT START -->

For technologies, project structure, shell commands, and other important context,
read the current implementation plan: specs/002-project-folder-label/plan.md

Supporting design artifacts (Spec Kit, feature 002-project-folder-label):

- specs/002-project-folder-label/spec.md — feature specification (what & why)
- specs/002-project-folder-label/research.md — Phase 0 decisions (cwd as the reliable
  source for folder names; lightweight first-entry extraction; fallback ladder)
- specs/002-project-folder-label/data-model.md — Project entity extension (folderName, cwd)
- specs/002-project-folder-label/contracts/ipc-contract.md — projects:list Project shape delta
- specs/002-project-folder-label/quickstart.md — folder-name label validation scenarios

Foundational architecture (Spec Kit, feature 001-log-viewer):

- specs/001-log-viewer/plan.md — Electron two-process design, structure, dependencies
- specs/001-log-viewer/contracts/ipc-contract.md — renderer↔main IPC API (the trust boundary)
- specs/001-log-viewer/data-model.md — log domain + view domain entities

Project-wide context lives in CONTEXT.md (domain vocabulary) and
docs/adr/0001-parse-in-main-stream-deltas.md (architecture decision).

<!-- SPECKIT END -->
