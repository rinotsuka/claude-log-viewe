# 実装計画: サイドメニューのセッション(uuid)をプロンプト単位にアコーディオン化する

**ブランチ**: `develop`（実ブランチ名 `developt`。本プロジェクトは main/develop のみ運用し
feature ブランチを作らない方針） | **作成日**: 2026-06-09 | **仕様**: [spec.md](./spec.md)

**入力**: 機能仕様 `/specs/003-prompt-grouped-timeline/spec.md`

## サマリー

左のサイドメニュー（[LeftMenu](../../src/components/LeftMenu.tsx) の `lm-sessions`）は現在、
セッション(uuid/タイトル)を**フラットなリスト**で並べている。本機能はこれを `uuid → プロンプト`の
**入れ子アコーディオン**にする: 各セッション(uuid = 大元)を開閉できる見出しにし、展開するとその
セッション内の**本物ユーザープロンプト一覧**を時系列の子項目として表示する。あわせてメインの
[Firing Timeline](../../src/components/FiringTimeline.tsx) を**選択スコープで切り替える**——uuid
（大元）選択時はセッション全体（前置き＋全往復）を統合表示し、プロンプト選択時はその1往復
（プロンプト→AI応答→途中の発火）だけを表示する。

技術的な核心は2つ:

1. **本物ユーザープロンプトの抽出（FR-007）**: プロンプト境界はユーザー起点の操作のみ。テキスト・
   スラッシュコマンド・画像のみの入力は境界、`tool_result` 専用 user やハーネス挿入の合成 user は
   境界にしない。Entry レベルの判別であり、main プロセスでしか持てない情報を要する（画像のみ／
   スラッシュ入力は現在テキストブロックを持たず leaf を生成しないため leaf からは復元できない）。
   よって ADR 0001（派生は main、レンダラは純粋な表示）に従い、抽出は **main の純関数**
   （新規 [electron/log/grouping.ts](../../electron/log/grouping.ts)）で行う。
2. **スコープ切り替えはレンダラ側のフィルタ**: タイムラインの内部構造（フラットなアコーディオン列）
   は維持し、各 `TimelineItem` に「どの本物プロンプトの往復に属すか」を示す `promptUuid` を main で
   付与する。レンダラは選択中プロンプトに一致する項目だけを描画する（uuid 選択時はフィルタ無し＝
   全往復）。再フェッチ不要・即時切り替え。

レンダラ側の変更は (a) サイドメニューのセッション・アコーディオン化（展開時にそのセッションの
プロンプト一覧を遅延取得して子表示）、(b) 選択状態へのプロンプト軸の追加（uuid 選択 or プロンプト
選択）、(c) タイムラインの `promptUuid` フィルタ、に限定される。タイムラインの既存の仮想スクロール・
入れ子アコーディオン（トランスクリプト／リスト型インジェクション／ツール結果のレイジー読込）・
検索・フィルタ・サマリーは維持する。プロジェクト列挙・選択方法、ログ読み取り方法、IPC の
トラストバウンダリ（[ADR 0001](../../docs/adr/0001-parse-in-main-stream-deltas.md)）は変更しない。

## 技術コンテキスト

**言語/バージョン**: TypeScript 5.x。main プロセス = Node（Electron バンドル）、レンダラ =
React 18+。001/002 から不変。

**主要依存**: 新規依存なし。プロンプト抽出は既存 `Entry[]` 上の純関数。サイドメニューの
アコーディオンと選択状態は既存の React + Zustand を再利用する。

**ストレージ**: 読み取り専用のログツリー。書き込みは一切なし。

**テスト**: Vitest（`extractPrompts` / `isRealUserPrompt` / `assignPromptUuids` のユニット:
本物プロンプト検出、合成 user の除外、スラッシュ/画像のみ入力、前置きの扱い、発火なし往復、
本物プロンプト皆無のフォールバック、往復範囲の `promptUuid` 付与）。Playwright-for-Electron
（E2E: セッション展開でプロンプト一覧、既定折りたたみ、uuid 選択で全往復・プロンプト選択で1往復、
すべて折りたたむ、ライブ追従での子追加）。

**対象プラットフォーム**: macOS デスクトップ（Electron 二プロセス）。001/002 と同一。

**プロジェクト種別**: デスクトップアプリ（main + preload + renderer）。

**パフォーマンス目標**: サイドメニューのセッション展開時に、そのセッションのプロンプト一覧を遅延
取得しても体感即時を保つ（プロンプト抽出は1セッションのパースのみ）。タイムラインのスコープ切り替えは
既ロード項目のクライアント側フィルタで即時。001 の表示目標（数万エントリで 3 秒以内）を維持。

**制約**: レンダラは `fs` に触れない（`contextIsolation: true` / `nodeIntegration: false`）。
本物プロンプト抽出と `promptUuid` 付与は main で完結し、確定済みのプロンプト一覧と
タグ付き `TimelineItem` のみを IPC で渡す。読み取り専用・オフライン可。本物プロンプト皆無でも
クラッシュせず安定フォールバックする。

**規模/スコープ**: タイムラインが対象とするのは現在選択中の1セッション（複数セッション横断なし）。
変更面はサイドメニューのセッション一覧の入れ子化、選択スコープ、タイムラインの `promptUuid`
フィルタに限定。既存の入れ子アコーディオン・読み取り専用・検索・フィルタ・サマリーは維持する。

## Constitution Check

_GATE: Phase 0 前に通過必須。Phase 1 後に再評価。_

プロジェクトに批准済みの憲章ファイル（`.specify/memory/constitution.md`）は存在しない。よって
Constitution Check は**空虚に通過**し、Complexity Tracking は意図的に空とする。

批准済み憲章がない代わりに、プロジェクト自身の文書化された指針を事実上のゲートとして踏襲し、
本計画はそのすべてを満たす:

- **セキュリティモデル（ADR 0001）**: 本物プロンプト抽出・`promptUuid` 付与を含む全ファイル
  読み取りと派生は main プロセスに限定。レンダラは確定済みのプロンプト一覧とタグ付き項目を
  受け取って描画するのみで `fs` に触れない。— 満たす。
- **読み取り専用**: ログファイルへの書き込み・削除はなし。— 満たす。
- **大規模での応答性**: プロンプト一覧は展開時に1セッション分だけ遅延取得し、スコープ切り替えは
  既ロード項目のクライアント側フィルタで再パースしない。— 満たす。
- **派生は main・表示はレンダラ**: プロンプト抽出は main の純関数（Vitest）で、レンダラは既存の
  仮想化・アコーディオン・選択状態を再利用する純粋な表示に留める。— 満たす。

_Phase 1 後の再評価: 依然 PASS。新規違反なし（根拠は [research.md](./research.md)）。_

## プロジェクト構造

### ドキュメント（本機能）

```text
specs/003-prompt-grouped-timeline/
├── plan.md              # 本ファイル（/speckit-plan 出力）
├── research.md          # Phase 0: 決定と根拠（本実行）
├── data-model.md        # Phase 1: Session Nav Node / Prompt Nav Item / promptUuid（本実行）
├── quickstart.md        # Phase 1: 実行可能な検証シナリオ（本実行）
├── contracts/           # Phase 1: session:prompts 新設 + session:open/delta 差分（本実行）
│   └── ipc-contract.md
├── checklists/
│   └── requirements.md  # 仕様品質チェックリスト（既存）
└── tasks.md             # Phase 2: /speckit-tasks 出力（ここでは作らない）
```

### ソースコード（リポジトリルート）

本機能で**触れる**既存ファイルと**新規**ファイルのみを示す（001/002 の構造は不変）:

```text
shared/
└── types.ts                 # PromptNavItem 型を追加; TimelineItem に promptUuid を追加;
                             #   session:prompts の req/res、ClaudeLogViewerAPI と IPC 定数を追加

electron/
├── log/
│   ├── grouping.ts          # 【新規】isRealUserPrompt / extractPrompts / assignPromptUuids
│   ├── openSession.ts       # items に promptUuid を付与し、prompts 一覧も返す
│   └── (sessions/companion) # session:prompts 用の軽量パース（既存パーサ再利用）
└── ipc/
    └── handlers.ts          # session:prompts チャネルを登録; session:delta に newPrompts を載せる

src/
├── components/
│   ├── LeftMenu.tsx         # セッション項目をアコーディオン化（展開でプロンプト子一覧）
│   └── FiringTimeline.tsx   # promptUuid による表示スコープ・フィルタ
├── state/
│   ├── selectionStore.ts    # selectedPromptUuid（uuid 選択 or プロンプト選択）を追加
│   └── sessionStore.ts      # openSession の prompts 保持; applyDelta の newPrompts 反映
├── app/
│   └── views.tsx            # サイドメニュー展開→prompts 取得、選択→スコープ配線
└── ipc/
    └── client.ts            # listSessionPrompts のラッパー追加

tests/
├── unit/
│   └── grouping.test.ts     # 【新規】境界検出/前置き/発火なし/フォールバック/promptUuid 付与
└── e2e/
    └── quickstart.spec.ts   # （既存に）セッション展開・スコープ切替・追従を追加
```

**構造判断**: 本物プロンプト抽出は ADR 0001 のトラストバウンダリをまたがず、main プロセスの純関数
[electron/log/grouping.ts](../../electron/log/grouping.ts) で行う（Entry のみに依存し、Electron
なしに Vitest で単体テスト可能——001 の「log/ は小さく純粋なモジュールに分解する」方針を踏襲）。
レンダラには確定済みの `PromptNavItem[]` と `promptUuid` タグ付き `TimelineItem[]` のみを渡す。
最上位の入れ子（uuid→プロンプト）は**サイドメニュー**に置き、タイムラインは**スコープ・フィルタ**で
切り替える——これによりタイムラインの既存の仮想スクロール・入れ子アコーディオン・検索・サマリーを
構造変更なしに再利用でき（root→section ツリー化は不要）、サマリー／検索のジャンプ（FR-013）も
従来どおり（uuid 選択の統合表示で）成立する。

## Complexity Tracking

> 正当化すべき憲章違反なし（批准済み憲章は存在しない）。表は意図的に空。

| 違反 | 必要な理由 | 却下した単純案の理由 |
| ---- | ---------- | -------------------- |
| —    | —          | —                    |
