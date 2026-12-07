# 本番環境

研究室内の非商用利用向けとする。
無料枠を超えた場合はサービスの利用制限を受け入れ、有料プランや有料トライアルへ変更しない。

| 項目       | 設定                                                       |
| ---------- | ---------------------------------------------------------- |
| URL        | https://revi-eta.vercel.app                                |
| Vercel     | `123popopcorns-projects/revi`、Hobby                       |
| Neon       | `revi` / `dry-dawn-94437563`、Free、Singapore              |
| PDF 保存先 | `revi-pdfs` / `store_mSxuAbXXpx9j2uC0`、private、Singapore |
| Node.js    | 22 系                                                      |

初回は鍵付きの研究室用リンクから開く。
リンクは手元の `output/access-link.txt` に保存し、Git や配布ファイルには含めない。
リンクを知る人は原稿を閲覧できるため、研究室内に限って共有する。

## Slack の設定

利用者が次の手順で本番の Slack 連携を設定する。

1. `slack-manifest.yaml` の受信先を `https://revi-eta.vercel.app/api/slack` にする。
2. Vercel の Production 環境に `SLACK_BOT_TOKEN` と `SLACK_SIGNING_SECRET` を登録する。
3. 本番を再デプロイし、Slack アプリをテスト用チャンネルに招待する。
4. PDF の登録、論文ページの表示、取り消しを試してから研究室で使う。

`SLACK_APP_TOKEN` と `SLACK_DEV_SIGNING_SECRET` は本番では不要とする。
DB、Blob、公開 URL、定期処理用の環境変数は設定済みである。
原稿は Slack からしか登録できないため、トークンが未設定の間は新しい原稿を登録できない。

## 再公開

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
vercel deploy --prod --yes --scope 123popopcorns-projects
```

本番ビルドには Webpack を使う。
Turbopack では Vercel への配布時にシンボリックリンクのエラーが発生するためである。
PDF.js はビルドに含め、PDF 画面はブラウザで読み込む。
`.vercelignore` で実データ、手元の出力、接続情報をアップロードから除外する。

手元の開発設定は本番と別に保つ。
Vercel CLI で開発設定を取り込んだときは、`BASE_URL` を手元の URL に戻してから `pnpm slack:dev` を起動し直す。

## 外部論文の初回収集

外部論文の候補は、定期処理が 1 日 1 回 Crossref から追加する。
初回デプロイ直後などで候補が空のときは、定期処理を一度だけ手で呼ぶ。

```sh
curl -H "Authorization: Bearer $CRON_SECRET" https://revi-eta.vercel.app/api/cron/acm
```
