# 返答言語

ユーザーへの返答は、常に日本語で行うこと（このプロジェクトでの恒久指示）。

<!-- SPECKIT START -->

For technologies, project structure, shell commands, and other important context,
read the current implementation plan: specs/003-prompt-grouped-timeline/plan.md

Supporting design artifacts (Spec Kit, feature 003-prompt-grouped-timeline):

- specs/003-prompt-grouped-timeline/spec.md — feature specification (side-menu session(uuid)
  → prompt accordion; timeline scoped by selection: uuid = whole session, prompt = one roundtrip)
- specs/003-prompt-grouped-timeline/research.md — Phase 0 decisions (extract real prompts in
  main as a pure module; nesting lives in the side menu; timeline scoping via per-item
  promptUuid client-side filter; lazy per-session prompt fetch; live-follow child add)
- specs/003-prompt-grouped-timeline/data-model.md — PromptNavItem type + TimelineItem.promptUuid
- specs/003-prompt-grouped-timeline/contracts/ipc-contract.md — new session:prompts channel;
  session:open prompts[] + promptUuid; session:delta newPrompts shape delta
- specs/003-prompt-grouped-timeline/quickstart.md — side-menu accordion + scope validation

Prior feature (Spec Kit, feature 002-project-folder-label):

- specs/002-project-folder-label/plan.md — project selector folder-name label

Foundational architecture (Spec Kit, feature 001-log-viewer):

- specs/001-log-viewer/plan.md — Electron two-process design, structure, dependencies
- specs/001-log-viewer/contracts/ipc-contract.md — renderer↔main IPC API (the trust boundary)
- specs/001-log-viewer/data-model.md — log domain + view domain entities

Project-wide context lives in CONTEXT.md (domain vocabulary) and
docs/adr/0001-parse-in-main-stream-deltas.md (architecture decision).

<!-- SPECKIT END -->
