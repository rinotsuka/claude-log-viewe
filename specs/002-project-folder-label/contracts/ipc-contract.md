# IPC コントラクト差分: プロジェクトフォルダ名ラベル

基盤は 001 の [ipc-contract.md](../../001-log-viewer/contracts/ipc-contract.md)。本機能は
**`projects:list` が返す `Project` 形状の拡張のみ**で、チャンネル名・呼び出し方・他の
チャンネルは変更しない。トラストバウンダリ（ADR 0001）も不変。

## 変更チャンネル: `projects:list`

- **方向**: renderer → main（`invoke`）
- **リクエスト**: `{}`（変更なし）
- **レスポンス**: `Promise<{ projects: Project[] }>`（形状拡張）

### `Project` 型（[shared/types.ts](../../../shared/types.ts)）

```ts
export interface Project {
  /** 完全なエンコード済みディレクトリ名。安定キー。変更なし。 */
  id: string;
  /** 新規: セレクタ主ラベル = 真の cwd の末尾セグメント。必ず非空。 */
  folderName: string;
  /** 新規: 判別用フルパス cwd。復元不能時は null。 */
  cwd: string | null;
  /** 既存: 可逆でないデコード結果。フォールバック/後方互換のため保持。 */
  decodedPath: string;
  sessionCount: number;
  lastActivityAt: number;
}
```

- `folderName` と `cwd` は main プロセスで確定済み。レンダラは導出もデコードも `fs`
  アクセスも行わない。
- `folderName` は 001 互換のため**必須・非空**。`cwd` のみ nullable。

## コントラクトの不変条件

1. `projects:list` を有効なルートに対して呼ぶと、サブディレクトリ1つにつき `Project` を
   1件返し、各件は非空の `folderName` を持つ（SC-004）。
2. 作業ディレクトリが `…/claude-log-viewer` のプロジェクトは `folderName === "claude-log-viewer"`
   を返し、`folderName` にパス区切り文字を含まない（SC-001, SC-002）。
3. 空／欠落／権限不足のルートでは引き続き `[]` を返し `logRoot:error` を送る（001 と同一）。
4. 2件以上の `Project` が同じ `folderName` を持つ場合でも、`id` は一意であり `cwd`
   （または `decodedPath`）でフルパスを区別できる（SC-003）。

## レンダラ側の利用（[LeftMenu.tsx](../../../src/components/LeftMenu.tsx)）

- `<option>` のラベル: `{p.folderName} ({p.sessionCount})`（従来は `p.decodedPath`）。
- `<option>` の `title`（ツールチップ）: `p.cwd ?? p.decodedPath`（従来は `p.id`）。
- `value` / `key`: 引き続き `p.id`（選択・路traversal ガードのキーは不変）。
