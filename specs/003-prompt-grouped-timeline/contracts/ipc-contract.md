# 契約: IPC の形状差分（003 サイドメニュー uuid→プロンプト アコーディオン化）

**ブランチ**: `develop` | **作成日**: 2026-06-09 | **計画**: [plan.md](../plan.md)

本書は [001 の IPC 契約](../../001-log-viewer/contracts/ipc-contract.md) に対する**差分のみ**を
規定する。トラストバウンダリ（[ADR 0001](../../../docs/adr/0001-parse-in-main-stream-deltas.md)）、
セキュリティ不変条件、読み取り専用性は**すべて不変**。本機能は1チャネルを新設し、既存ペイロードを
後方互換に拡張する。具体的な TypeScript は [shared/types.ts](../../../shared/types.ts) に置く
（[data-model.md](../data-model.md) 参照）。

---

## 不変条件（再確認）

- `BrowserWindow` は `contextIsolation: true` / `nodeIntegration: false` / `sandbox: true`。
  レンダラは `fs` を持たない。
- 本物プロンプト抽出・`promptUuid` 付与は **main プロセスで完結**し、確定済みの `PromptNavItem[]` と
  タグ付き `TimelineItem` のみをレンダラへ渡す（研究 D1）。
- API はログに対し**読み取り専用**。

---

## 新規チャネル `session:prompts`（Request/Response）

サイドメニューのセッション・アコーディオンを展開したときに、当該セッションのプロンプト一覧を遅延
取得する（研究 D8, FR-002）。

- **Req**: `{ projectId: string; sessionId: string }`
- **Res**: `{ prompts: PromptNavItem[] }`
- **備考**:
  - main は当該セッションの main ログをパースし、`extractPrompts(entries)` の結果を返す。
  - 本物プロンプトが無いセッションは `{ prompts: [] }`（または前置き1件のみ）。クラッシュさせない
    （FR-012）。
  - `PromptNavItem = { uuid, summary, order, firingSummary?, isPreamble? }`
    （[data-model.md](../data-model.md)）。
  - IPC 定数 `IPC.sessionPrompts = 'session:prompts'` と `ClaudeLogViewerAPI.listSessionPrompts`
    を [shared/types.ts](../../../shared/types.ts) に追加。

## `session:open`（形状差分）

- **Req**: 不変 — `{ projectId, sessionId, follow }`
- **Res**: `OpenSessionResult`。後方互換に拡張:
  - `items: TimelineItem[]` の各要素に **`promptUuid`** を付与（属する往復の起点プロンプト uuid。
    前置きは `"preamble"`）。並び・id・content は不変（フラットなまま）。
  - **追加** `prompts: PromptNavItem[]` — 当該セッションのプロンプト一覧（サイドメニューが選択中
    セッションの子表示に再利用できる。`session:prompts` と同じ内容）。
  - `summary` / `endOffset` / `skippedLines` は不変。`summary.firstItemId` は leaf を指す（FR-013）。
- **備考**: タイムラインのスコープ表示はレンダラ側で `item.promptUuid === selectedPromptUuid` の
  フィルタとして実現する（uuid 選択時はフィルタ無し＝全往復）。サーバ側の範囲切り出しはしない
  （研究 D2/D7）。

## `session:delta`（イベント、形状差分）

ライブ追従の増分（研究 D9, FR-010）。`SessionDelta` を後方互換に拡張する。

- 既存: `{ sessionId, items, summaryPatch, endOffset, skippedLines }`
- 変更/追加:
  - `items` の新 leaf に **`promptUuid`** を付与済みにする（main で判定）。
  - **追加** `newPrompts?: PromptNavItem[]` — デルタ中に現れた新しい本物プロンプト。レンダラは
    該当セッションが展開済みなら、その子一覧の末尾に追加する。
- **マージ規則（レンダラ）**: `items` は従来どおり追記（[sessionStore](../../../src/state/sessionStore.ts)
  `applyDelta`）。`newPrompts` があれば該当セッションのプロンプト一覧キャッシュ末尾へ連結。
  `summaryPatch` は従来どおり Summary 件数へ反映（`patchSummary` 不変）。

## その他のチャネル

- `sessions:list` / `agentRun:load` / `toolResult:load` / `projects:list` / `logRoot:*` /
  `settings:*` / `session:close` / `follow:set` / `project:activeChanged` / `session:newFile` /
  `logRoot:error`: **不変**。
  - 補足: `agentRun:load` / `toolResult:load` が返す入れ子項目（トランスクリプト等）はスコープ表示
    でも従来どおり親 leaf 配下に展開される（FR-006）。

---

## 後方互換性メモ

- 追加はすべて任意フィールド／新チャネル（`PromptNavItem`, `TimelineItem.promptUuid`,
  `OpenSessionResult.prompts`, `SessionDelta.newPrompts`, `session:prompts`）。構造的クローン
  （Electron IPC）で JSON シリアライズ可能であることは維持（関数・クラス不可）。
- `items` はフラットなまま（root→section ツリー化はしない）。レンダラの `flatten` /
  `indexParents` / `scrollToItem` は変更不要で、スコープは `isVisible` への `promptUuid` 条件追加で
  実現する。
