# タスク: サイドメニューのセッション(uuid)をプロンプト単位にアコーディオン化する

**入力**: `/specs/003-prompt-grouped-timeline/` の設計ドキュメント

**前提**: [plan.md](./plan.md)（必須）, [spec.md](./spec.md)（ユーザーストーリー）, [research.md](./research.md), [data-model.md](./data-model.md), [contracts/ipc-contract.md](./contracts/ipc-contract.md), [quickstart.md](./quickstart.md)

**テスト**: 本機能はテストを含める。プロジェクトは既に Vitest（`npm test`）＋ Playwright（`npm run test:e2e`）を採用しており、plan の「テスト」節と quickstart がユニット／E2E シナリオを定義しているため。

**構成**: タスクはユーザーストーリー単位でグループ化し、各ストーリーを独立して実装・テスト可能にする。本機能は既存の 001/002 実装（コミット済み）への**追加・修正**であり、グリーンフィールドではない。

## フォーマット: `[ID] [P?] [Story] 説明`

- **[P]**: 並列実行可能（別ファイル・未完了タスクへの依存なし）
- **[Story]**: 対応するユーザーストーリー（US1, US2, US3）
- 説明には正確なファイルパスを含む

## パス規約

Electron 二プロセス構成（[plan.md](./plan.md)）。main = `electron/`、renderer = `src/`、共有型 = `shared/`、テスト = `tests/`（`unit/` `integration/` `e2e/` `fixtures/`）。

---

## Phase 1: Setup（共有インフラ）

**目的**: 本機能の検証に必要な「複数の本物プロンプトを含むセッション」フィクスチャを用意する。新規依存はなし（Node 組み込み `fs`/`path` のみ）。

- [x] T001 [P] テストフィクスチャを拡張: 単一セッション内に (a) 前置き（skill_listing / agent_listing_delta / mcp_instructions_delta / nested_memory）、(b) 本物プロンプト A（テキスト。skill 発火＋agent 実行＋tool 呼び出しを誘発）、(c) 本物プロンプト B（スラッシュコマンド or 画像のみの入力。text ブロックを持たない）、(d) 本物プロンプト C（発火なしの純 Q&A）、(e) 各往復途中の `tool_result` 専用 user エントリ（合成的＝境界にしない）、を含むセッションを `tests/fixtures/logroot/` 配下へ用意する（生成は [tests/fixtures/build-fixtures.mjs](../../tests/fixtures/build-fixtures.mjs) を拡張/再生成し、`tests/fixtures/paths.ts` に参照を追加）

---

## Phase 2: Foundational（ブロッキング前提）

**目的**: 全ストーリーが依存する共有型と IPC 形状。後方互換の任意フィールド／新チャネルのみ（[contracts/ipc-contract.md](./contracts/ipc-contract.md)）。

**⚠️ CRITICAL**: このフェーズ完了までユーザーストーリーの作業は開始できない

- [x] T002 [shared/types.ts](../../shared/types.ts) §B に型を追加: `FiringCounts`（skill/agent/tool/instruction/hook の件数）と `PromptNavItem { uuid; summary; order; firingSummary?; isPreamble? }`、および既存 `TimelineItem` へ任意フィールド `promptUuid?: string` を追加（[data-model.md](./data-model.md)）。doc コメントを付す
- [x] T003 [shared/types.ts](../../shared/types.ts) に IPC 拡張を追加: 定数 `IPC.sessionPrompts = 'session:prompts'`、`ClaudeLogViewerAPI.listSessionPrompts(req)` の宣言、`session:prompts` の Req `{ projectId; sessionId }` / Res `{ prompts: PromptNavItem[] }`、`OpenSessionResult` に `prompts: PromptNavItem[]` を追加、`SessionDelta` に `newPrompts?: PromptNavItem[]` を追加（[contracts/ipc-contract.md](./contracts/ipc-contract.md)。T002 に依存）

**チェックポイント**: 共有型・IPC 形状が整い、US1/US2/US3 の実装を開始できる

---

## Phase 3: User Story 1 - サイドメニューでセッションをプロンプト単位に展開して辿る（優先度: P1）🎯 MVP

**ゴール**: 左サイドメニューのセッション(uuid)一覧をアコーディオン化し、展開時に当該セッションの本物ユーザープロンプト一覧を時系列の子項目として遅延取得・表示する。既定は全折りたたみ。

**独立したテスト**: 複数の本物プロンプトを含むセッションを開き、サイドメニューのセッション(uuid)を展開すると、本物プロンプトが時系列の子項目として並ぶ（折りたたみ時は uuid/タイトル見出しのみ）ことを確認する（SC-001, SC-004）。

### Tests for User Story 1 ⚠️（実装より先に書き、失敗することを確認）

- [x] T004 [P] [US1] `isRealUserPrompt` / `extractPrompts` のユニットテストを作成（テキスト/画像のみ/スラッシュ=境界、`tool_result` 専用/合成 user=非境界、要約・order・任意 `firingSummary`・前置きの `isPreamble` 子、本物プロンプト皆無時は空 or 前置きのみ）（[tests/unit/grouping.test.ts](../../tests/unit/grouping.test.ts)。D3/D4/D5/D6/D10）
- [x] T005 [P] [US1] `session:prompts` の統合テストを追加（リッチセッションで `prompts` が本物プロンプト数と一致、合成 user が含まれない、本物プロンプト無しセッションでクラッシュせず空/前置きのみを返す）（[tests/integration/session-prompts.test.ts](../../tests/integration/session-prompts.test.ts)。SC-001/SC-004/FR-012）

### Implementation for User Story 1

- [x] T006 [US1] 純述語 `isRealUserPrompt(entry)` を実装（`type==='user'` かつ `content` に `tool_result` 以外のブロックが1つ以上＝真、`tool_result` 専用/合成 user＝偽。利用可能なら `isMeta`/`userType`/`isSidechain` 等の補助フラグを実フィクスチャで確認のうえ条件に追加）（新規 [electron/log/grouping.ts](../../electron/log/grouping.ts)。D3/D4）
- [x] T007 [US1] 純関数 `extractPrompts(entries): PromptNavItem[]` を実装（本物プロンプトを時系列収集し `uuid`/`summary`（先頭テキスト、画像のみ・スラッシュは種別ラベル）/`order` を付与、任意で `firingSummary` を当該往復の leaf 集計から算出、前置きがあれば `isPreamble` 子を先頭に置く）（[electron/log/grouping.ts](../../electron/log/grouping.ts)。T006 に依存。D5/D6/D10）
- [x] T008 [US1] `session:prompts` ハンドラを実装: 当該セッションの main ログをパースし `extractPrompts` の結果のみを返す（タイムラインは開かない。既存パーサ/`companion` を再利用）（[electron/ipc/handlers.ts](../../electron/ipc/handlers.ts)、必要なら [electron/log/sessions.ts](../../electron/log/sessions.ts)/[electron/log/companion.ts](../../electron/log/companion.ts)。T007 に依存。FR-002/D8）
- [x] T009 [P] [US1] レンダラ IPC ラッパー `listSessionPrompts(projectId, sessionId)` を追加（[src/ipc/client.ts](../../src/ipc/client.ts)）
- [x] T010 [US1] セッション id ごとの `PromptNavItem[]` キャッシュと「展開状態」、および展開時に `listSessionPrompts` を遅延取得して保持する状態/アクションを追加（[src/state/sessionStore.ts](../../src/state/sessionStore.ts)。D8。T009 に依存）
- [x] T011 [US1] サイドメニューのセッション項目を開閉アコーディオン化（既定折りたたみ＝uuid/タイトル見出しのみ、展開でプロンプト子一覧を表示、子は要約と任意の発火概要を見出しに持つ）（[src/components/LeftMenu.tsx](../../src/components/LeftMenu.tsx)。FR-001/FR-002/FR-003。T010 に依存）
- [x] T012 [US1] サイドメニュー展開→`listSessionPrompts` 取得→子一覧描画の配線（[src/app/views.tsx](../../src/app/views.tsx)。T010/T011 に依存）
- [x] T013 [P] [US1] E2E: セッション展開で本物プロンプト A/B/C が時系列子項目として並び、既定は全折りたたみ、合成 user が子に出ないことを検証（[tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts)。S1/S3）

**チェックポイント**: US1 単独で完全に機能・テスト可能（サイドメニューの uuid→プロンプト アコーディオンが成立）

---

## Phase 4: User Story 2 - 選択スコープでタイムライン表示を切り替える（優先度: P1）

**ゴール**: 各 `TimelineItem` に往復の `promptUuid` を main で付与し、サイドメニューの選択（uuid=全往復統合 / プロンプト=その1往復）に応じてタイムラインをクライアント側フィルタでスコープ表示する。既存の入れ子アコーディオン・検索・サマリーは維持。

**独立したテスト**: skill/agent/tool が混在するセッションで、(a) uuid を選ぶと全往復が見え、(b) 1プロンプトを選ぶとその往復だけ（プロンプト→応答→途中の全発火）が表示され他往復が出ないこと、(c) 入れ子の事象アコーディオン展開が維持されることを確認する（SC-003, FR-004/005/006）。

### Tests for User Story 2 ⚠️（実装より先に書き、失敗することを確認）

- [x] T014 [P] [US2] `assignPromptUuids(entries, items)` のユニットテストを追加（各項目が属する往復の `promptUuid` を持つ、前置き項目は `"preamble"`、本物プロンプト皆無のフォールバックで全項目が安定タグ付け）（[tests/unit/grouping.test.ts](../../tests/unit/grouping.test.ts)。D5/D10）
- [x] T015 [P] [US2] `session:open` の統合テストを拡張（`items` の各要素に `promptUuid` が付与され、`prompts` が返り、前置きが `"preamble"`、`summary.firstItemId` が従来どおり leaf を指すこと）（[tests/integration/session-open.test.ts](../../tests/integration/session-open.test.ts)。FR-004/005/013）

### Implementation for User Story 2

- [x] T016 [US2] 純関数 `assignPromptUuids(entries, items): TimelineItem[]` を実装（各項目に往復の起点プロンプト `promptUuid` を付与、最初の本物プロンプト前は `"preamble"`）（[electron/log/grouping.ts](../../electron/log/grouping.ts)。T006/T007 に依存。D5）
- [x] T017 [US2] `openSession` を更新し `OpenSessionResult` に `prompts: PromptNavItem[]` を追加、`items` の各要素へ `assignPromptUuids` で `promptUuid` を付与（並び・id・content・`summary` は不変、`firstItemId` は leaf のまま）（[electron/log/openSession.ts](../../electron/log/openSession.ts)。T016 に依存。FR-013/contracts）
- [x] T018 [US2] 選択モデルに `selectedPromptUuid: string | null` を追加（uuid 見出し選択→`selectSession` ＋ `selectedPromptUuid = null`、プロンプト子選択→当該セッションを開いた上で `selectedPromptUuid = <uuid>`）（[src/state/selectionStore.ts](../../src/state/selectionStore.ts)。D7/FR-004/005）
- [x] T019 [US2] タイムラインのスコープ・フィルタを実装（`selectedPromptUuid` が null なら全項目、非 null なら `item.promptUuid === selectedPromptUuid` の項目のみ描画。既存の `flatten`/`indexParents`/`scrollToItem`/入れ子アコーディオンは不変、`isVisible` にスコープ条件を追加）（[src/components/FiringTimeline.tsx](../../src/components/FiringTimeline.tsx)。D7/FR-005/006）
- [x] T020 [US2] `openSession` の `prompts` 反映と、プロンプト子選択→`selectedPromptUuid` 設定→スコープ表示の配線（uuid 選択時はフィルタ無し＝統合表示）（[src/app/views.tsx](../../src/app/views.tsx)、必要なら [src/state/sessionStore.ts](../../src/state/sessionStore.ts)。T017/T018/T019 に依存）
- [x] T021 [P] [US2] E2E: uuid 選択で全往復統合、プロンプト選択でその1往復だけ（他往復非表示）、エージェント発火展開でサブエージェント・トランスクリプトがレイジー入れ子展開、サマリーチップ/検索ジャンプが統合表示で維持されることを検証（[tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts)。S2/S5）

**チェックポイント**: US1＋US2 で要望の核心（大元 uuid=全統合、プロンプト=その往復で何が動いたか）が成立。MVP 完成

---

## Phase 5: User Story 3 - 一括開閉・ナビゲーション・ライブ追従（優先度: P3）

**ゴール**: サイドメニューの「すべて折りたたむ／展開する」操作と、ライブ追従中に新しい本物プロンプトが現れたら該当セッション配下に子を末尾追加する仕上げ。

**独立したテスト**: 多数セッション展開状態で「すべて折りたたむ」を実行して uuid 見出しだけの俯瞰になること、ライブ追従中に新プロンプトが現れたら該当セッション配下に子が追加され、選択スコープ表示が逐次更新されることを確認する（SC-002, SC-006）。

### Tests for User Story 3 ⚠️（実装より先に書き、失敗することを確認）

- [x] T022 [P] [US3] tail デルタの統合テストを追加（追記に新しい本物プロンプトが含まれると `SessionDelta.newPrompts` に当該 `PromptNavItem` が載り、新 leaf に `promptUuid` が付与済みであること）（[tests/integration/live-follow.test.ts](../../tests/integration/live-follow.test.ts)。D9/FR-010/SC-006）

### Implementation for User Story 3

- [x] T023 [US3] tail のデルタ生成に `isRealUserPrompt` 判定を適用し、新 leaf に `promptUuid` を付与、新出の本物プロンプトを `SessionDelta.newPrompts` に載せる（[electron/log/tail.ts](../../electron/log/tail.ts)、必要なら [electron/ipc/handlers.ts](../../electron/ipc/handlers.ts)。T006/T016 に依存。D9）
- [x] T024 [US3] `applyDelta` を拡張し、`newPrompts` があれば該当セッションのプロンプト一覧キャッシュ末尾へ連結（`items` の追記・`summaryPatch` は従来どおり）（[src/state/sessionStore.ts](../../src/state/sessionStore.ts)。T010/T023 に依存。FR-010）
- [x] T025 [US3] サイドメニューに「すべて折りたたむ／すべて展開する」操作を追加（全セッション・アコーディオンの一括開閉）（[src/components/LeftMenu.tsx](../../src/components/LeftMenu.tsx)。FR-009/SC-002）
- [x] T026 [P] [US3] E2E: 「すべて折りたたむ」で uuid 見出しだけの俯瞰になること、ライブ追従中に新プロンプト子が末尾追加され選択スコープが逐次更新されることを検証（[tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts)。S4/S6）

**チェックポイント**: 一括開閉とライブ追従が機能し、全ストーリーが独立して動作する

---

## Phase 6: Polish & 横断的関心事

**目的**: 仕上げと最終検証。

- [x] T027 [P] 本物プロンプト皆無セッション・発火なし往復のフォールバックを最終確認（サイドメニューの uuid 見出し安定表示、展開で空/前置きのみ、選択でクラッシュ・空欄・誤グルーピングなし）（[tests/unit/grouping.test.ts](../../tests/unit/grouping.test.ts) ＋ [tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts) の S7。FR-011/FR-012/SC-005）
- [x] T028 [P] 変更ファイルに型チェック・lint・整形を適用（`npm run typecheck && npm run lint && npm run format`）
- [x] T029 [P] 成果物間の整合を最終確認（[quickstart.md](./quickstart.md) のコマンドが実スクリプト `npm test` / `npm run test:e2e` と一致、[contracts/ipc-contract.md](./contracts/ipc-contract.md) の `session:prompts`/`OpenSessionResult.prompts`/`SessionDelta.newPrompts` が [shared/types.ts](../../shared/types.ts) と一致、[data-model.md](./data-model.md) の型と実装の一致）
- [x] T030 [quickstart.md](./quickstart.md) の全検証（S1〜S7）を実行（`npm test && npm run test:e2e` ＋ `npm run dev` での手動確認）し SC-001〜SC-006 を満たすことを確認

---

## 依存関係と実行順序

### フェーズ依存

- **Setup (Phase 1 / T001)**: 依存なし。即開始可
- **Foundational (Phase 2 / T002→T003)**: Setup 後。全ユーザーストーリーをブロック
- **User Stories (Phase 3+)**: Foundational 完了後に開始可
- **Polish (Phase 6)**: 対象ストーリー完了後

### ユーザーストーリー依存

- **US1 (P1)**: Foundational 後に開始可。`grouping.ts` の `isRealUserPrompt`/`extractPrompts` を新設
- **US2 (P1)**: Foundational 後に開始可。`assignPromptUuids`（T016）は US1 の `isRealUserPrompt`/`extractPrompts`（T006/T007）に依存。サイドメニュー（US1）と表示スコープ（US2）が噛み合って要望が成立する不可分の P1
- **US3 (P3)**: US1（プロンプト一覧キャッシュ）と US2（`promptUuid` 付与）の上に成り立つ仕上げ。`newPrompts` 反映（T024）は T010/T023 に依存

### 各ストーリー内

- テスト（T004/T005, T014/T015, T022）を先に書き、失敗を確認してから実装
- US1: T006→T007（純ロジック）→ T008（IPC）→ T009→T010（状態）→ T011→T012（表示・配線）
- US2: T016（純ロジック）→ T017（main 配線）→ T018→T019（状態・表示）→ T020（配線）
- US3: T023（main）→ T024（状態）／T025（表示）

### 並列機会

- T004 と T005 は別ファイルで並列可（同様に T014/T015、T022 も独立記述可）
- `grouping.ts`（T006/T007/T016）は同一ファイルのため逐次
- `LeftMenu.tsx`（T011/T025）・`views.tsx`（T012/T020）・`sessionStore.ts`（T010/T024）は同一ファイル内では逐次
- E2E（T013/T021/T026）は対象ストーリー完了後に並列記述可
- Polish の T027/T028/T029 は並列可

---

## 並列実行例: User Story 1

```bash
# US1 のテストを先に並列で作成:
Task: "isRealUserPrompt/extractPrompts ユニットテスト in tests/unit/grouping.test.ts"
Task: "session:prompts 統合テスト in tests/integration/session-prompts.test.ts"
```

---

## 実装戦略

### MVP First（User Story 1 ＋ User Story 2）

1. Phase 1: Setup（リッチなマルチプロンプト・フィクスチャ）
2. Phase 2: Foundational（共有型・IPC 形状 — 全ストーリーをブロック）
3. Phase 3: User Story 1（サイドメニューの uuid→プロンプト アコーディオン＋遅延取得）
4. Phase 4: User Story 2（`promptUuid` 付与＋選択スコープのタイムライン切替）
5. **停止して検証**: uuid 選択で全統合、プロンプト選択でその往復だけ（SC-001/003/004）。ここで要望の核心が成立。デモ可

### Incremental Delivery

1. Setup + Foundational → 基盤完成
2. US1 追加 → 独立検証（サイドメニュー展開でプロンプト一覧）
3. US2 追加 → 独立検証 → デモ（MVP！スコープ切替で「何が動いたか」）
4. US3 追加 → 独立検証 → デモ（一括開閉・ライブ追従）
5. 各ストーリーは前のストーリーを壊さず価値を追加

---

## メモ

- [P] = 別ファイル・依存なし
- [Story] ラベルでトレーサビリティを確保
- 実装前にテストの失敗を確認
- 追加はすべて任意フィールド／新チャネル（後方互換）。`items` はフラットなまま、`fs` はレンダラに触れさせない（ADR 0001）
- 各タスクまたは論理的グループごとにコミット（ブランチは `developt` 上、新ブランチは作らない）
- 各チェックポイントで停止しストーリーを独立検証可能
