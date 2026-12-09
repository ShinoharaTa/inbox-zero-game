# 通知を消化する

届き続ける通知を、スワイプか ✗ で消していくジョークのブラウザゲーム。
返信が要る通知を消すと「既読スルー」で失敗。一括選択・自動既読・定型返信などを解禁しながら、Day 10 の通知ゼロを目指します。

## 開発

```sh
npm ci
npm run dev    # http://127.0.0.1:5173
npm test
npm run build  # dist/
```

Cloudflare Workers の静的アセットとして公開しています（`wrangler.jsonc`。ビルドは `npm run build`、デプロイは `npx wrangler deploy`）。
