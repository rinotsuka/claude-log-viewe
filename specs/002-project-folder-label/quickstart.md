# クイックスタート検証: プロジェクトフォルダ名ラベル

本機能がエンドツーエンドで動くことを示す実行可能な検証シナリオ。詳細は
[data-model.md](./data-model.md) と [contracts/ipc-contract.md](./contracts/ipc-contract.md)
を参照。

## 前提

- 001 の開発環境が動作する（`npm install` 済み、`npm run dev` でアプリ起動可）。
- ログルート配下に少なくとも1つ、cwd が `…/claude-log-viewer` のプロジェクトがある
  （本リポジトリで実際に作業していれば自然に存在する）。

## ユニット検証（Vitest）

`deriveFolderName`（純関数）を対象に、main を起動せず実行する。

```bash
npm run test:unit -- folderName
```

期待する振る舞い（[data-model.md](./data-model.md) 導出規則に対応）:

| 入力 cwd | 入力 decodedPath | 期待 folderName | 検証する要件 |
|----------|------------------|-----------------|--------------|
| `/Users/foo/claude-log-viewer` | （任意） | `claude-log-viewer` | FR-002 ハイフン保持 / SC-001 |
| `null`（取得不可） | `/Users/foo/claude/log/viewer` | `viewer` | FR-005 フォールバック |
| `null` | `""` | （= `id`、非空） | FR-005 / SC-004 最終手段 |
| `/Users/a/proj` と `/Users/b/proj` | — | 双方 `proj`（id と cwd で判別可） | FR-004 / SC-003 |

合格基準: 全ケースで非空ラベルを返し、ハイフンが区切りに変換されないこと。

## E2E 検証（Playwright-for-Electron）

```bash
npm run test:e2e
```

または手動確認:

```bash
npm run dev
```

1. アプリ起動後、左メニューの **Project セレクタ**を開く。
2. **結果（SC-001/SC-002）**: 本プロジェクトが `claude-log-viewer (N)` と表示され、
   `claude/log/viewer` のようなスラッシュ区切りで表示されない。
3. 任意の項目に**ホバー（ツールチップ）**する。
4. **結果（FR-004/SC-003）**: フルパスの作業ディレクトリ（例
   `/Users/foo/claude-log-viewer`）が補助表示される。
5. **結果（FR-006）**: 各ラベルにセッション数 `(N)` が引き続き併記される。

## エッジ確認

- **同名フォルダ**: 異なる親配下に同じ末尾フォルダ名のプロジェクトを2つ用意し、
  ツールチップのフルパスで判別して意図した方を選択できること（SC-003）。
- **cwd 復元不能**: 空または cwd を含まないセッションのみのプロジェクトでも、セレクタが
  空欄やクラッシュにならず安定したラベルを表示すること（SC-004）。

## 合格の定義

- ユニット・E2E がすべてグリーン。
- セレクタ内の全プロジェクトがフォルダ名でラベル付けされ、表示フォルダ名にパス区切りを
  含まない（SC-002）。
- 真のパスを復元できないプロジェクトを含め、空欄・誤ラベル・破綻が一切ない（SC-004）。
