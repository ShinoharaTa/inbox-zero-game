# 進み具合

- C2 モックを Vite+TS へ移植（失敗時は 100 件の区切りから再開、チュートリアルのスキップ、ENDLESS の足場）
- 確定バランス（docs/balance.md）を実装: Day3 以降の式、定型返信・判子つき一括・要約・AI 仕分け・自動返信、Day10 のエンドと延長戦、連射を 600ms 以内に数える
- Cloudflare Workers（静的アセット、workers.dev）で公開。シェアの URL はページ自身の URL
- バランス v2（docs/balance.md 8・10 章）を実装: Day1〜5 は手動＋怒り、Day6 から自動既読と一括（必殺技）、Day14 でエンド、延長戦は Day60 まで（51.7B 件）
