# タスク: プロジェクトセレクタにフォルダ名を正しく表示する

**入力**: `/specs/002-project-folder-label/` の設計ドキュメント

**前提**: [plan.md](./plan.md)（必須）, [spec.md](./spec.md)（ユーザーストーリー）, [research.md](./research.md), [data-model.md](./data-model.md), [contracts/ipc-contract.md](./contracts/ipc-contract.md), [quickstart.md](./quickstart.md)

**テスト**: 本機能はテストを含める。プロジェクトは既に Vitest（`npm test`）＋ Playwright（`npm run test:e2e`）を採用しており、quickstart がユニット／E2E シナリオを定義しているため。

**構成**: タスクはユーザーストーリー単位でグループ化し、各ストーリーを独立して実装・テスト可能にする。本機能は既存の 001 実装（コミット済み）への**修正**であり、グリーンフィールドではない。

## フォーマット: `[ID] [P?] [Story] 説明`

- **[P]**: 並列実行可能（別ファイル・未完了タスクへの依存なし）
- **[Story]**: 対応するユーザーストーリー（US1, US2）
- 説明には正確なファイルパスを含む

## パス規約

Electron 二プロセス構成（[plan.md](./plan.md)）。main = `electron/`、renderer = `src/`、共有型 = `shared/`、テスト = `tests/`（`unit/` `integration/` `e2e/` `fixtures/`）。

---

## Phase 1: Setup（共有インフラ）

**目的**: テストフィクスチャの準備。新規依存はなし（Node 組み込み `fs`/`path` のみ）。

- [X] T001 [P] テストフィクスチャを追加: (a) エントリの `cwd` がハイフン付きフォルダで終わるセッション（例 `/Users/alice/product/claude-log-viewer`）、(b) 末尾フォルダ名が同一で親が異なるプロジェクト2件、(c) **`cwd` を含まない／空のセッションのみのプロジェクト1件（SC-004 フォールバック検証用）** を `tests/fixtures/logroot/` 配下に用意する（生成スクリプトを使う場合は `tests/fixtures/build-fixtures.mjs` も更新）

---

## Phase 2: Foundational（ブロッキング前提）

**目的**: 両ストーリーが依存する共有データ形状。

**⚠️ CRITICAL**: このフェーズ完了までユーザーストーリーの作業は開始できない

- [X] T002 `Project` インターフェースに `folderName: string`（必須・非空）と `cwd: string | null` を追加し、doc コメントを更新する（[shared/types.ts](../../shared/types.ts)）。`projects:list` の戻り形状はこの型を通すのみで IPC チャンネルは不変（[contracts/ipc-contract.md](./contracts/ipc-contract.md)）

**チェックポイント**: 共有型が整い、US1/US2 の実装を開始できる

---

## Phase 3: User Story 1 - フォルダ名でプロジェクトを認識する（優先度: P1）🎯 MVP

**ゴール**: セレクタの主ラベルを、エンコード id の可逆でないデコードではなく、セッションに記録された真の `cwd` の末尾セグメント（`folderName`）にする。ハイフンを保持し、復元不能時は安定フォールバックする。

**独立したテスト**: 作業ディレクトリが `…/claude-log-viewer` のプロジェクトを含む状態でセレクタを開き、`claude-log-viewer` と表示され `/claude/log/viewer` のようなスラッシュ区切りにならないことを確認する（SC-001, SC-002）。

### Tests for User Story 1 ⚠️（実装より先に書き、失敗することを確認）

- [X] T003 [P] [US1] `deriveFolderName` のユニットテストを作成（cwd→basename でハイフン保持／cwd=null→`basename(decodedPath)`／両者空→`id`／常に非空）（[tests/unit/folderName.test.ts](../../tests/unit/folderName.test.ts)）
- [X] T004 [P] [US1] `listProjects` の統合テストを追加（[tests/integration/projects-sessions.test.ts](../../tests/integration/projects-sessions.test.ts)）。検証項目: (a) 最新セッションから `folderName=basename(cwd)` と `cwd` が埋まる、(b) **全プロジェクトの `folderName` がパス区切り `/` を含まない（SC-002）**、(c) **cwd 欠落プロジェクトでも `folderName` が非空にフォールバックする（SC-004、T001(c) フィクスチャ使用）**

### Implementation for User Story 1

- [X] T005 [US1] 純関数 `deriveFolderName(cwd, decodedPath, id)` を3段階フォールバック（cwd→decodedPath→id）で実装（[electron/log/logRoot.ts](../../electron/log/logRoot.ts)）
- [X] T006 [US1] 最新（最大 mtime）セッションの先頭から `cwd` を持つ最初の有効エントリを部分読み取りで抽出するヘルパーを実装（全文パースしない／既存 `JsonlParser` を1チャンク流用、[electron/log/parser.ts](../../electron/log/parser.ts)）（[electron/log/logRoot.ts](../../electron/log/logRoot.ts)）。エントリ選択規則: 先頭から走査し最初に**非空の `cwd` を持つ有効エントリ**を採用（`isSidechain` でも可）。読み切っても `cwd` が無ければ `null` を返しフォールバックへ（U1）
- [X] T007 [US1] `listProjects` を更新し各 `Project` に `folderName` と `cwd` を設定（T005, T006 に依存）（[electron/log/logRoot.ts](../../electron/log/logRoot.ts)）
- [X] T008 [US1] 主ラベルを `{folderName} ({sessionCount})` に変更（`decodedPath` を置換、`value`/`key` は `id` のまま）（[src/components/LeftMenu.tsx](../../src/components/LeftMenu.tsx)）
- [X] T009 [P] [US1] E2E: セレクタが `claude-log-viewer` を表示しパス区切りを含まないことを検証（[tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts)）

**チェックポイント**: US1 単独で完全に機能・テスト可能（バグの核心が解消）

---

## Phase 4: User Story 2 - 同じフォルダ名のプロジェクトを見分ける（優先度: P2）

**ゴール**: 末尾フォルダ名が同一で親が異なるプロジェクトを、ツールチップのフルパスで判別できるようにする。`cwd` フィールドは US1 で既に取得済みのため、本ストーリーは表示の薄い追加。

**独立したテスト**: 同じフォルダ名・異なる親のプロジェクト2件を用意し、ツールチップのフルパスで区別して意図した方を選択できることを確認する（SC-003）。

### Tests for User Story 2 ⚠️

- [X] T010 [P] [US2] E2E: `<option>` のツールチップ（title）にフルパス `cwd` が表示され、同名フォルダ2件が判別可能なことを検証（[tests/e2e/quickstart.spec.ts](../../tests/e2e/quickstart.spec.ts)）

### Implementation for User Story 2

- [X] T011 [US2] `<option>` の `title` を `cwd ?? decodedPath` に変更（従来の `id` ツールチップを置換、US1 で埋めた `cwd` を利用）（[src/components/LeftMenu.tsx](../../src/components/LeftMenu.tsx)）

**チェックポイント**: US1・US2 が独立して機能（同名でも判別可能）

---

## Phase 5: Polish & 横断的関心事

**目的**: 仕上げと検証。

- [X] T012 [P] 変更ファイルに型チェック・lint・整形を適用（`npm run typecheck && npm run lint && npm run format`）
- [X] T013 [P] 成果物間の整合を最終確認（[quickstart.md](./quickstart.md) のコマンドが実スクリプト `npm test` / `npm run test:e2e` と一致、[plan.md](./plan.md) のブランチ表記、[data-model.md](./data-model.md) のフォールバック優先順位注記）。※ analyze 指摘 I1/I2/A1 は反映済み、本タスクは回帰確認
- [X] T014 quickstart.md の全検証を実行（`npm test && npm run test:e2e` ＋ セレクタの手動確認）し SC-001〜SC-004 を満たすことを確認

---

## 依存関係と実行順序

### フェーズ依存

- **Setup (Phase 1)**: 依存なし。即開始可
- **Foundational (Phase 2 / T002)**: Setup 後。全ユーザーストーリーをブロック
- **User Stories (Phase 3+)**: Foundational 完了後に開始可
- **Polish (Phase 5)**: 対象ストーリー完了後

### ユーザーストーリー依存

- **US1 (P1)**: Foundational 後に開始可。他ストーリー非依存
- **US2 (P2)**: Foundational 後に開始可。表示する `cwd` は US1（T007）で埋まるため、US2 の実装（T011）は T007 に依存。ただし E2E（T010）は独立記述可

### 各ストーリー内

- テスト（T003/T004, T010）を先に書き、失敗を確認してから実装
- US1: T005・T006（純ロジック）→ T007（配線）→ T008（表示）
- US2: T011 は T007 に依存

### 並列機会

- T003 と T004 は別ファイルで並列可
- T005 と T006 は同一ファイル（logRoot.ts）のため逐次
- US1 完了後、US2 の E2E（T010）は他作業と並列記述可
- T012・T013 は並列可

---

## 並列実行例: User Story 1

```bash
# US1 のテストを先に並列で作成:
Task: "deriveFolderName ユニットテスト in tests/unit/folderName.test.ts"
Task: "listProjects 統合テスト in tests/integration/projects-sessions.test.ts"
```

---

## 実装戦略

### MVP First（User Story 1 のみ）

1. Phase 1: Setup（フィクスチャ）
2. Phase 2: Foundational（`Project` 型拡張 — 全ストーリーをブロック）
3. Phase 3: User Story 1（cwd→folderName 導出＋ラベル表示）
4. **停止して検証**: セレクタが `claude-log-viewer` を表示しスラッシュにならないこと（SC-001/SC-002）
5. ここで要望の核心は解決。デモ可

### Incremental Delivery

1. Setup + Foundational → 基盤完成
2. US1 追加 → 独立検証 → デモ（MVP！バグ修正完了）
3. US2 追加 → 独立検証 → デモ（同名判別）
4. 各ストーリーは前のストーリーを壊さず価値を追加

---

## メモ

- [P] = 別ファイル・依存なし
- [Story] ラベルでトレーサビリティを確保
- 実装前にテストの失敗を確認
- 各タスクまたは論理的グループごとにコミット（ブランチは `developt` 上、新ブランチは作らない）
- 各チェックポイントで停止しストーリーを独立検証可能
