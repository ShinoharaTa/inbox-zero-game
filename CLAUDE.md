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
| テスト | `npm test`（vitest。DOM なしの `src/balance.ts` と `src/logic.ts` だけ） |

- dev / preview は 127.0.0.1 にバインド済み。起動前に `ss -ltnp` で衝突を見る。確認が終わったら、PID を確かめて `kill <pid>` で止める（`pkill -f` は使わない）。
- 画面の確認は `ui-check` skill。スマホ幅 390x844 で撮る。

## 構成

- `src/balance.ts`: **調整する数値はすべてここ。** 日の件数 `TOTALS` / `dayTotal` / 累計 `cumulativeBefore`、Day1〜5 の返信要 `replyCount` と怒り `ANGER`・借り `DEBT_CAP`、Day6 以降の日ごとの値 `dayParams`（自動既読の速さ・一括の量と休み）、`END_DAY`（14）、`LAST_DAY`（60）、演出の時間 `FX` と日の切り替え `TL`、表示の丸め `fmt` / `sig3` / `swipeOf`。
  **数値の正本は `docs/balance.md`。** balance.ts を変えたら docs と `test/balance.test.ts` を合わせる（テストは docs の表を読んで全日を照合する）。**ほかのファイルに数値を直書きしない。**
- `src/content.ts`: 通知の文面、定型返信の気まずい返事、催促、失敗の文言
- `src/logic.ts`: DOM に依存しない純粋な関数（Day1〜5 の生成、Day6 以降のカード `makeCard`、怒り・借り・催促、一括の取り分 `bulkTake`、連射の段取り `burstPlan`、解禁の判定、日の切り替えの段取り `dayChange` / `morningSteps`（節目の日だけ全尺。判定は `fullChange`、ほかは短縮版）、日付）。テストは `test/logic.test.ts` と `test/balance.test.ts`
- `src/state.ts`: 状態 `S` と、localStorage の記録（キー `hush-notif-v2`）
- `src/view.ts`: カードの描画（FLIP）、HUD、一括ボタン、飛ばすアニメ、自動既読の手、浮かぶ +N、バナー
- `src/game.ts`: 消す・定型返信・一括（必殺技）・自動既読（rAF の `frame()`）・怒りと失敗・やり直し・日の流れ（`runSteps` で 夜 → 暗転 → 解禁 → 朝 → アラーム → 通知が積もる → START、Day14 でエンド → 延長戦 → Day60 で真エンド）
- `src/tutorial.ts`: Day1 のコーチマークとスキップ
- `src/share.ts`: シェアのシート
- `src/debug.ts`: DBG パネル（Day1〜60 へ飛ぶ、各状態の作成）
- `src/main.ts`: 起動と URL パラメータ（`?day=6&state=open&auto=1` など。`state` は open / empty / fail / night / unlock / alarm / fill / start / end / trueend。画面確認用）
- `src/style.css`: 全 CSS

## DBG パネル

開発時（`npm run dev`）は常に出る。本番ビルドでは出ず、URL に `#debug` があるときだけ出る（`debug.ts` は dynamic import）。

## 罠

- CSS の `backdrop-filter` は `-webkit-backdrop-filter` を**先に**書く。逆順だと、ビルド時の CSS 圧縮で標準のほうが消え、ぼかしが効かなくなる。
- 失敗時の戻りは、その日の記録（`S.log`: 開始時の消化数・返信数・初期の並び）から作り直す。怒りは `S.angerStart` に戻す。消化を数える処理は `countCards()` / `countOne()` を通す。
- 何件も消す処理（一括・定型返信）は `burst()` を通す。自動既読は rAF の `frame()` で一定間隔に 1 枚ずつ取り、取った件数をまとめて数える。動かすのは見えているカードだけで、見えていない分は最初の段（120ms）で数え、数え終わりは `FX.burstMaxMs`（600ms）以内。1 件ずつ setTimeout で数えると、件数が多い日に固まる。
- 残り件数は枚数ではなく件数で数える（Day6 以降は 1 枚に何件も入り、見えていない分は `S.pool`）。`countItems()` を使う。カードは最大 `STACK` 枚まで `refill()` で補う。
- 日の切り替えは `dayChange()` が返す段取りを `runSteps()` が順に流す。途中で別の段取りが始まると前のは止まる（トークンで判定）。段を足すときは logic.ts の型 `Step` と test を合わせる。
