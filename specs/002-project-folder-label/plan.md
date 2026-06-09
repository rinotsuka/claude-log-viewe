# 実装計画: プロジェクトセレクタにフォルダ名を正しく表示する

**ブランチ**: `develop`（実ブランチ名 `developt`。本プロジェクトは main/develop のみ運用し
feature ブランチを作らない方針） | **作成日**: 2026-06-09 | **仕様**: [spec.md](./spec.md)

**入力**: 機能仕様 `/specs/002-project-folder-label/spec.md`

## サマリー

プロジェクトセレクタは現在、各プロジェクトをエンコード済みディレクトリ名（例:
`-Users-foo-claude-log-viewer`）から**可逆でないデコード**で復元した `decodedPath`
（`/Users/foo/claude/log/viewer`）で表示している。Claude は絶対 cwd を `/`→`-` 置換で
エンコードするためハイフンとパス区切りが区別できず、`claude-log-viewer` が
`claude/log/viewer` に化ける（バグの核心）。

本計画は、**真の作業ディレクトリの信頼できるソース**＝セッション JSONL に各行が記録して
いる `cwd` フィールド（[shared/types.ts](../../shared/types.ts) `Entry.cwd`）を用い、
`folderName = path.basename(cwd)` を導出してセレクタの主ラベルにする。フルパスは
ツールチップ／補助表示として保持し、同名フォルダの判別手段を残す（FR-004）。cwd を
復元できない場合は、従来の `decodedPath` の末尾セグメントへ安定フォールバックする
（FR-005）。変更は主に main プロセスの Project 列挙（`electron/log/logRoot.ts`）と
`shared/types.ts` の `Project` 型、レンダラの [LeftMenu.tsx](../../src/components/LeftMenu.tsx)
に限定され、IPC のトラストバウンダリ（[ADR 0001](../../docs/adr/0001-parse-in-main-stream-deltas.md)）
は維持する。

## 技術コンテキスト

**言語/バージョン**: TypeScript 5.x。main プロセス = Node（Electron バンドル）、
レンダラ = React 18+。001 から不変。

**主要依存**: 新規依存なし。Node 組み込み `fs`/`path` のみ。既存パーサ
（[electron/log/parser.ts](../../electron/log/parser.ts) `JsonlParser`）を再利用して
セッション先頭行から `cwd` を抽出する。

**ストレージ**: 読み取り専用のログツリー。本機能でも書き込みは一切行わない。

**テスト**: Vitest（`deriveFolderName` のユニット: ハイフン保持、フォールバック、
同名衝突、cwd 欠落）。Playwright-for-Electron（E2E: セレクタ表示が
`claude-log-viewer` でありスラッシュを含まないこと、ツールチップにフルパス）。

**対象プラットフォーム**: macOS デスクトップ（Electron 二プロセス）。001 と同一。

**プロジェクト種別**: デスクトップアプリ（main + preload + renderer）。

**パフォーマンス目標**: プロジェクト一覧取得（`projects:list`）が大規模ライブラリでも
軽量であること。各プロジェクトにつき**最新セッション1ファイルの先頭1エントリのみ**を
部分読み取りして cwd を得る（全文パースはしない）。一覧表示は体感即時を維持する。

**制約**: レンダラは `fs` に触れない（`contextIsolation: true` / `nodeIntegration: false`）。
cwd 抽出は main プロセス内で完結し、`Project` に確定済みフィールドを載せて IPC で渡す。
読み取り専用・オフライン可。cwd 抽出が失敗してもクラッシュせず空ラベルも出さない。

**規模/スコープ**: ログルート1 → プロジェクト多数 → セッション多数。変更面は
セレクタのラベル導出に限定。表示するプロジェクト集合・セッション読込・読み取り専用保証は
不変（spec「スコープはセレクタのラベルに限定」）。

## Constitution Check

_GATE: Phase 0 前に通過必須。Phase 1 後に再評価。_

`.specify/memory/constitution.md` は**未批准のテンプレート**（全プレースホルダ）であり、
強制可能な具体ゲートを定義しない。よって Constitution Check は**空虚に通過**し、
Complexity Tracking は意図的に空とする。

批准済み憲章がない代わりに、プロジェクト自身の文書化された指針を事実上のゲートとして
踏襲し、本計画はそのすべてを満たす:

- **セキュリティモデル（ADR 0001）**: cwd 抽出を含む全ファイル読み取りは main プロセスに
  限定。レンダラは確定済み `Project` を受け取るのみで `fs` に触れない。— 満たす。
- **読み取り専用**: ログファイルへの書き込み・削除はなし。— 満たす。
- **大規模での応答性**: 一覧時はプロジェクトあたり1ファイルの先頭1エントリのみ部分読み取り、
  全文パースを避ける。— 満たす。

_Phase 1 後の再評価: 依然 PASS。新規違反なし（根拠は [research.md](./research.md)）。_

## プロジェクト構造

### ドキュメント（本機能）

```text
specs/002-project-folder-label/
├── plan.md              # 本ファイル（/speckit-plan 出力）
├── research.md          # Phase 0: 決定と根拠（本実行）
├── data-model.md        # Phase 1: Project エンティティの拡張（本実行）
├── quickstart.md        # Phase 1: 実行可能な検証シナリオ（本実行）
├── contracts/           # Phase 1: projects:list の Project 形状差分（本実行）
│   └── ipc-contract.md
├── checklists/
│   └── requirements.md  # 仕様品質チェックリスト（既存）
└── tasks.md             # Phase 2: /speckit-tasks 出力（ここでは作らない）
```

### ソースコード（リポジトリルート）

本機能で**触れる**既存ファイルのみを示す（001 の構造は不変）:

```text
shared/
└── types.ts                 # Project に folderName / cwd を追加（任意フィールド）

electron/
└── log/
    └── logRoot.ts           # cwd 抽出 + deriveFolderName; listProjects が両値を載せる

src/
└── components/
    └── LeftMenu.tsx         # 主ラベル = folderName、title(ツールチップ) = フルパス cwd

tests/
├── unit/
│   └── folderName.test.ts   # deriveFolderName: ハイフン保持/フォールバック/同名/欠落
└── e2e/
    └── (既存 E2E に) セレクタ表示の検証を追加
```

**構造判断**: 変更は ADR 0001 のトラストバウンダリをまたがない。cwd の読み取りと
`folderName` の確定は main プロセス（`electron/log/logRoot.ts`）で行い、レンダラには
確定済み値のみを渡す。フォルダ名導出ロジック（`deriveFolderName`）は純関数として
切り出し、Vitest で Electron なしに単体テストする（001 の「log/ は小さく純粋に保つ」方針を踏襲）。

## Complexity Tracking

> 正当化すべき憲章違反なし（憲章は未批准テンプレート）。表は意図的に空。

| 違反 | 必要な理由 | 却下した単純案の理由 |
| ---- | ---------- | -------------------- |
| —    | —          | —                    |
