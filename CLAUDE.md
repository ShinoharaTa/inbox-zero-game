# 通知を消化する（inbox-zero-game）

通知をスワイプか ✗ で消していくジョークのブラウザゲーム。Vite + 素の TypeScript（strict）。ランタイムの依存なし。
公開先は Cloudflare Pages（`npm run build` → `dist/`）。元のモックは `docs/mock/c2.html`。

## コマンド

Node は `~/.nvm` の v24。**非対話シェルには PATH が通っていない**ので、先に `source ~/.nvm/nvm.sh`
（またはフルパス `~/.nvm/versions/node/v24.20.0/bin`）。

| 用途 | コマンド |
|---|---|
| 依存 | `npm ci` |
| 開発 | `npm run dev`（127.0.0.1:5173） |
| ビルド | `npm run build`（型検査 + vite build） |
| 本番の確認 | `npm run preview`（127.0.0.1:4173） |
| テスト | `npm test`（vitest。DOM なしの `src/logic.ts` だけ） |

- dev / preview は 127.0.0.1 にバインド済み。起動前に `ss -ltnp` で衝突を見る。確認が終わったら、PID を確かめて `kill <pid>` で止める（`pkill -f` は使わない）。
- 画面の確認は `ui-check` skill。スマホ幅 390x844 で撮る。

## 構成

- `src/balance.ts`: **調整する数値はすべてここ。** 1 日の件数 `daysCount(day)`、表示枚数 `PAGE_STEPS`、自動既読 `AUTO`、解禁 `UNLOCKS`、返信要の割合、失敗時の区切り `CHECKPOINT_EVERY`、最終日 `FINAL_DAY`、`ENDLESS`、一括禁止の日。
  **ほかのファイルに数値を直書きしない。**
- `src/content.ts`: 通知の文面（PLAIN / MSG / REPLY / LONG）
- `src/logic.ts`: DOM に依存しない純粋な関数（日ごとの生成、段階の判定、区切りへの戻し、チュートリアルのスキップ、日付）。テストは `test/logic.test.ts`
- `src/state.ts`: 状態 `S` と、localStorage の記録
- `src/view.ts`: カードの描画（FLIP）、HUD、飛ばすアニメ、上から出るバナー
- `src/game.ts`: 消す・一括・自動既読・失敗・やり直し・日の流れ（夜 → 翌朝）
- `src/tutorial.ts`: Day1 のコーチマークとスキップ
- `src/share.ts`: シェアのシート
- `src/debug.ts`: DBG パネル
- `src/main.ts`: 起動と URL パラメータ（`?day=3&tut=0&state=open` など。画面確認用）
- `src/style.css`: 全 CSS

## DBG パネル

開発時（`npm run dev`）は常に出る。本番ビルドでは出ず、URL に `#debug` があるときだけ出る（`debug.ts` は dynamic import）。

## 罠

- CSS の `backdrop-filter` は `-webkit-backdrop-filter` を**先に**書く。逆順だと、ビルド時の CSS 圧縮で標準のほうが消え、ぼかしが効かなくなる。
- 失敗時の戻りは、その日の処理の記録（`S.log`）から作り直す。消化を数える処理は `countOne()` を通す（通さないと区切りがずれる）。
