# Phase 0 リサーチ: サイドメニューの uuid→プロンプト アコーディオン化

**機能**: 003-prompt-grouped-timeline | **計画**: [plan.md](./plan.md)

技術コンテキストに NEEDS CLARIFICATION は残っていない（言語・依存・プラットフォームは 001/002
から不変、新規依存なし）。本書は本機能に固有の設計判断とその根拠を記録する。

---

## D1. プロンプト抽出を行う層 — main プロセスの純関数

- **決定**: 本物ユーザープロンプトの抽出は **main プロセス**の新規純関数
  [electron/log/grouping.ts](../../electron/log/grouping.ts)（`isRealUserPrompt` /
  `extractPrompts` / `assignPromptUuids`）で行い、レンダラには確定済みの `PromptNavItem[]` と
  `promptUuid` タグ付き `TimelineItem[]` を渡す。
- **根拠**:
  - **正しさに必要な情報が main にしかない**: 本物プロンプト判定（D3）は Entry レベルの判別を
    要する。画像のみ／スラッシュコマンドのプロンプトは現在テキストブロックを持たず leaf を一切
    生成しない（[buildTimeline](../../electron/log/classify.ts) は text/thinking が空の user を
    スキップ）。leaf 列だけからは境界を復元できない。
  - **ADR 0001 の一貫性**: 「パースと派生は main、レンダラは純粋な表示」。`buildTimeline` /
    `buildSummary` と同じ層に抽出を置くのが既存の粒度に合う。
  - **テスト容易性**: Entry のみに依存する純関数として Electron なしに Vitest で単体テストできる。
- **却下した代替案**: レンダラで抽出: 境界検出に必要な Entry 情報が leaf に無いため不可。却下。

## D2. 入れ子はサイドメニュー、タイムラインはスコープ・フィルタ

- **決定**: `uuid → プロンプト`の入れ子アコーディオンは**サイドメニュー**
  （[LeftMenu](../../src/components/LeftMenu.tsx)）に置く。タイムラインは内部構造（フラットな
  アコーディオン列）を維持し、各 `TimelineItem` に `promptUuid`（属する往復の起点プロンプト
  uuid）を付与して、レンダラが選択中プロンプトに一致する項目だけを描画する。uuid（大元）選択時は
  フィルタ無し＝全往復を統合表示。
- **根拠**: 仕様の確定回答（「サイドメニューの uuid をアコーディオン化」「uuid 選択は全表示、
  プロンプト選択はその往復」）に直結。タイムラインを root→section ツリーに再構成する案より
  はるかに小さい変更で済み、既存の仮想スクロール・入れ子アコーディオン・検索・サマリー・フィルタを
  **構造変更なしに**再利用できる。スコープ切り替えは既ロード項目のクライアント側フィルタで即時。
- **却下した代替案**:
  - **タイムラインを root→section→leaf の入れ子ツリーに再構成（初版の案）**: ユーザー意図
    （サイドメニュー側のアコーディオン）と異なり、IPC・描画・デルタ protocol を大きく変える。却下。
  - **プロンプト選択時にサーバ側で範囲を切って再フェッチ**: 既に全項目をロード済みなので再パースは
    無駄。クライアント側 `promptUuid` フィルタの方が単純・即時。却下。

## D3. 本物のユーザープロンプトの判定（FR-007, SC-004）

- **決定**: `isRealUserPrompt(entry)` を次で定義する純述語とする。
  - 真（=往復境界／プロンプト・ナビ項目）: `entry.type === 'user'` かつ `message.content` に
    **`tool_result` 以外のブロックが1つ以上**含まれる（text／image／その他ユーザー由来ブロック）。
    テキスト・画像のみ・スラッシュコマンドはここに該当。
  - 偽（=境界にしない）: `content` が **`tool_result` のみ**の user、ハーネス挿入の合成 user（D4）。
- **根拠**: スラッシュ／画像のみはテキストを持たない場合があるため、「テキストの有無」ではなく
  「tool_result 以外のブロックの有無」を基準にする（FR-007・エッジケースを満たす）。
- **却下した代替案**: 「text ブロックの有無」だけで判定: 画像のみ／スラッシュを取りこぼす。却下。

## D4. 合成的 user エントリの判別

- **決定**: (a) `content` が `tool_result` ブロックのみ、または (b) Entry に harness 由来を示す
  メタフラグがある user を synthetic とみなし境界にしない。実装時に
  [shared/types.ts](../../shared/types.ts) の `Entry` と実フィクスチャで利用可能なフラグ
  （例: `isMeta`, `userType`, `isSidechain`）を確認し、観測できたものを条件に追加する。観測でき
  なくても (a) のブロック種別判定だけで主要ケース（tool_result 専用 user）は確実に除外できる。
- **根拠**: 一次信号（ブロック種別）で確実に動かし、補助信号は実データで裏取りしてから足す。

## D5. プロンプトの要約と往復範囲（`promptUuid` 付与）

- **決定**:
  - `extractPrompts(entries)`: 本物プロンプトを時系列に収集し、各々を
    `{ uuid, summary, order, firingSummary? }` の `PromptNavItem` にする。`summary` は起点プロンプト
    の先頭テキスト（画像のみ／スラッシュは種別ラベル）。`firingSummary` は任意（D6）。
  - `assignPromptUuids(entries, items)`: 各 `TimelineItem` に、それが属する往復の起点プロンプト
    uuid を `promptUuid` として付与する。範囲は「ある本物プロンプトから次の本物プロンプト直前まで」。
    最初の本物プロンプトより前の項目（前置き）は `promptUuid = "preamble"`（センチネル）。
- **根拠**: レンダラはこの2つで「サイドメニューのプロンプト一覧」と「タイムラインのスコープ・
  フィルタ」を構成できる（D2）。サマリー／検索の `firstItemId` は leaf を指し続ける（FR-013）。

## D6. プロンプト・ナビ項目の発火概要（任意, FR-002 補助）

- **決定**: `PromptNavItem.firingSummary?: FiringCounts`（kind 別件数）を任意で持たせ、サイド
  メニューの子見出しに「何が動いたか」を添えられるようにする。算出は当該往復の leaf を
  `classifyFirings` 相当で集計。無くても FR は満たす（要約だけでも可）ため P1 のコアには必須でない。
- **根拠**: 要望の「ユーザーのプロンプトに対し agents, skills など何が動いたか確認できる」を、
  選択前のサイドメニュー上でも軽く示せると有用。

## D7. 選択モデル — uuid 選択 vs プロンプト選択

- **決定**: [selectionStore](../../src/state/selectionStore.ts) に `selectedPromptUuid: string | null`
  を追加する。
  - セッション(uuid)見出しを選択 → 既存の `selectSession` に加え `selectedPromptUuid = null`
    （タイムラインは全往復＝統合表示, FR-004）。
  - プロンプト子項目を選択 → 当該セッションを開いた上で `selectedPromptUuid = <prompt uuid>`
    （タイムラインはその往復だけ, FR-005）。
  - タイムラインは `selectedPromptUuid` が null なら全項目、非 null なら `item.promptUuid ===
selectedPromptUuid` の項目のみを描画する（[FiringTimeline](../../src/components/FiringTimeline.tsx)
    の `isVisible` にスコープ条件を追加）。
- **根拠**: 表示スコープを選択状態の一軸で表現でき、再フェッチ不要。既存の検索ジャンプ・フィルタは
  全表示（uuid 選択）時に従来どおり機能する。

## D8. サイドメニューのアコーディオンとプロンプト一覧の遅延取得

- **決定**: セッション項目を開閉アコーディオンにし、**展開時にそのセッションのプロンプト一覧を
  遅延取得**する（新 IPC `session:prompts`, [contracts](./contracts/ipc-contract.md)）。取得結果は
  レンダラでセッション id ごとにキャッシュする。既定は全セッション折りたたみ（FR-003）。
- **根拠**: 一覧表示時に全セッションをパースするのは重い（プロジェクトにセッション多数）。展開した
  セッションだけを1回パースする方が応答性を保てる（001 の「一覧は軽量」方針と一貫）。
- **却下した代替案**: `sessions:list` で全プロンプトを返す: 重すぎる。却下。

## D9. ライブ追従での子追加（FR-010, SC-006）

- **決定**: tail デルタにも `isRealUserPrompt` 判定を適用し、`session:delta` に `newPrompts?:
PromptNavItem[]` を載せる。新 leaf には main で `promptUuid` を付与済みにする。レンダラは
  該当セッションが展開済みなら新プロンプト子を末尾に追加し、進行中の往復はそのプロンプト選択時の
  スコープ表示で逐次更新される。
- **根拠**: 既存のデルタ追記モデル（追加バイトのみ）を保ったままサイドメニューの子追加と
  スコープ更新を成立させる。

## D10. フォールバックとエッジケース（FR-008, FR-011, FR-012）

- **決定**:
  - 本物プロンプト皆無のセッション: `extractPrompts` は空（または前置きのみ）を返し、サイドメニュー
    の uuid 見出しは安定表示、展開しても空一覧（または前置き子のみ）でクラッシュしない。uuid 選択時の
    統合表示には全 leaf（前置き含む）を出す（FR-012）。
  - 前置き（最初の本物プロンプト前の初期化インジェクション）: 項目は `promptUuid = "preamble"`。
    プロンプト一覧では先頭の特別子「セッション開始（前置き）」として示してよい（FR-008）。
  - 発火なし往復: `PromptNavItem` は生成され、選択時にプロンプトと応答が出る（空でも欠落させない,
    FR-011）。
- **根拠**: SC-005（破綻なし）を満たすための明示フォールバック。
