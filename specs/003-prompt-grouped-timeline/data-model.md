# データモデル: サイドメニューの uuid→プロンプト アコーディオン化

**機能**: 003-prompt-grouped-timeline | **計画**: [plan.md](./plan.md) | **判断根拠**:
[research.md](./research.md)

本機能は**新しいログ・ドメイン型を導入しない**（読み取り対象の JSONL スキーマは不変）。変更は
**ビュー・ドメイン**に限られる: (1) サイドメニューのプロンプト一覧を表す新エンティティ
`PromptNavItem`、(2) タイムラインのスコープ用に既存 [TimelineItem](../../shared/types.ts) へ
`promptUuid` を付与、の2点。

---

## 新規型 — `PromptNavItem`（[shared/types.ts](../../shared/types.ts) §B に追加）

サイドメニューのセッション・アコーディオンを展開したときに並ぶ、1往復の起点プロンプトを表すナビ
項目（研究 D5）。

```ts
/** セクション・ヘッダー/プロンプト見出し用の発火件数（kind 別）。研究 D6。 */
export interface FiringCounts {
  skill: number;
  agent: number;
  tool: number;
  instruction: number;
  hook: number;
}

/** サイドメニューのプロンプト子項目（1本物プロンプト = 1往復の起点）。研究 D5。 */
export interface PromptNavItem {
  /** 起点プロンプトの Entry uuid。タイムラインのスコープ・フィルタのキー（= promptUuid）。 */
  uuid: string;
  /** 子見出しに出す要約（先頭テキスト。画像のみ/スラッシュは種別ラベル）。 */
  summary: string;
  /** セッション内の時系列順（0 始まり）。 */
  order: number;
  /** 任意: その往復で動いた発火の kind 別件数（「何が動いたか」の概要）。研究 D6。 */
  firingSummary?: FiringCounts;
  /** 前置き（最初の本物プロンプト前）を表す特別子のとき true。研究 D10。 */
  isPreamble?: boolean;
}
```

## 既存型の拡張 — `TimelineItem`（§B）

タイムラインのスコープ・フィルタ用に、後方互換の**任意フィールド**を追加する。leaf の従来の使い方
は不変。

```ts
export interface TimelineItem {
  // …既存フィールドはそのまま…

  /**
   * この項目が属する往復の起点プロンプト uuid（研究 D5）。最初の本物プロンプト前の前置き項目は
   * "preamble"（センチネル）。レンダラは selectedPromptUuid と一致する項目だけを描画する
   * （uuid 選択時はフィルタ無し＝全往復）。
   */
  promptUuid?: string;
}
```

---

## エンティティ（spec「主要エンティティ」との対応）

### セッション・ナビゲーション・ノード (Session Nav Node)

- サイドメニューのセッション一覧の各アコーディオン。1セッション(uuid)を表し、uuid が「大元」。
- レンダラの表現: 既存の `SessionMeta`（[shared/types.ts](../../shared/types.ts)）に、展開状態
  （レンダラ内メモリ）と遅延取得した `PromptNavItem[]`（セッション id ごとにキャッシュ）を紐づける。
  新しい永続型は不要。
- 既定で折りたたみ（FR-003）。選択するとタイムラインを統合表示（`selectedPromptUuid = null`）。

### プロンプト・ナビ項目 (Prompt Nav Item) → `PromptNavItem`

- セッション・ナビ・ノードの子。1本物プロンプト＝1往復の起点。選択するとタイムラインをその往復に
  スコープ（`selectedPromptUuid = uuid`, FR-005）。

### 起点プロンプト (Originating Prompt) — 判定述語 `isRealUserPrompt`

- 真: `type==='user'` かつ `content` に `tool_result` 以外のブロックが1つ以上（text／image／
  スラッシュ）。偽: `tool_result` のみ／合成 user（研究 D3/D4）。

### 往復スコープ (Roundtrip Scope)

- 起点プロンプトから次の本物プロンプト直前までの全 `TimelineItem`。`promptUuid` で表現（研究 D5）。

### 前置き (Preamble)

- 最初の本物プロンプト前の初期化インジェクション。項目は `promptUuid = "preamble"`。プロンプト
  一覧では `isPreamble: true` の先頭特別子として示してよい（FR-008, 研究 D10）。

---

## 派生（main プロセス）

[electron/log/grouping.ts](../../electron/log/grouping.ts)（純関数, Vitest）:

1. `isRealUserPrompt(entry): boolean` — 研究 D3/D4 の述語。
2. `extractPrompts(entries): PromptNavItem[]` — 本物プロンプトを時系列収集し、要約・order・任意の
   `firingSummary` を付与。前置きがあれば `isPreamble` の特別子を先頭に置いてよい。
3. `assignPromptUuids(entries, items): TimelineItem[]` — 各項目に属する往復の `promptUuid` を付与
   （前置きは "preamble"）。

[openSession.ts](../../electron/log/openSession.ts) はこれらを用いて、`OpenSessionResult` に
`prompts: PromptNavItem[]` を追加し、`items` の各要素へ `promptUuid` を付与して返す（Summary は
従来どおりフラット leaf から `buildSummary` で構築、`firstItemId` は leaf を指す）。

新 IPC `session:prompts`（[contracts/ipc-contract.md](./contracts/ipc-contract.md)）は、サイド
メニューのアコーディオン展開時に当該セッションをパースして `prompts: PromptNavItem[]` だけを返す
（タイムラインを開かずにプロンプト一覧を遅延取得, 研究 D8）。ライブ追従のデルタは `newPrompts?:
PromptNavItem[]` を載せ、新 leaf には `promptUuid` を付与済みにする（研究 D9）。
