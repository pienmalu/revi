# 本番環境

研究室内の非商用利用向け。無料枠を超えた場合は利用制限を受け入れ、有料プランや有料トライアルへ変更しない。

| 項目      | 設定                                                       |
| --------- | ---------------------------------------------------------- |
| URL       | https://revi-eta.vercel.app                                |
| Vercel    | `123popopcorns-projects/revi`、Hobby                       |
| Neon      | `revi` / `dry-dawn-94437563`、Free、Singapore              |
| PDF保存先 | `revi-pdfs` / `store_mSxuAbXXpx9j2uC0`、private、Singapore |
| Node.js   | 22系                                                       |

初回は鍵付きの研究室用リンクから開く。
リンクは手元の `output/access-link.txt` に保存し、Gitや配布ファイルには含めない。
リンクを知る人は原稿を閲覧できるため、研究室内で共有する。

## Slackの設定（利用者が行う）

1. `slack-manifest.yaml` の受信先を `https://revi-eta.vercel.app/api/slack` にする。
2. VercelのProduction環境に `SLACK_BOT_TOKEN` と `SLACK_SIGNING_SECRET` を登録する。
3. 本番を再デプロイし、Slackアプリをテスト用チャンネルに招待する。
4. PDFの登録、論文ページの表示、取り消しを試してから研究室で使う。

`SLACK_APP_TOKEN` と `SLACK_DEV_SIGNING_SECRET` は本番では不要。
DB・Blob・公開URL・定期処理用の環境変数は設定済み。
原稿はSlackからしか登録できないため、トークンがない間は新しい原稿を登録できない。

## 再公開

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
vercel deploy --prod --yes --scope 123popopcorns-projects
```

本番ビルドにはWebpackを使う。
TurbopackではVercelへの配布時にシンボリックリンクのエラーが発生したため。
PDF.jsはビルドに含め、PDF画面はブラウザで読み込む。
`.vercelignore` で実データ・バックアップ・接続情報をアップロードから除外する。

手元の開発設定は本番と別に保つ。
Vercel CLIで開発設定を取り込んだときは、`BASE_URL` を手元のURLに戻してから `pnpm slack:dev` を起動し直す。

## 2026年11月30日の再設計（本番には未反映）

[仕様](spec.md)に合わせてアプリを作り直した。本番のDBとデプロイは、この時点では以前のままである。
反映するときは次の順で行う。

1. NeonのDBをバックアップする（`0002_redesign` は表と列を消すため、元に戻せない）。
2. 本番の `DATABASE_URL` を渡して `pnpm exec drizzle-kit migrate` を実行する。
3. `vercel deploy --prod` で公開する。定期処理は `/api/cron/acm` に変わる。
4. 外の論文の候補は空なので、最初の収集を一度だけ手で呼ぶ（`curl -H "Authorization: Bearer $CRON_SECRET" https://revi-eta.vercel.app/api/cron/acm`）。
5. Slackアプリの説明を `slack-manifest.yaml` に合わせる。権限とイベントの購読は変わらない。
6. 起動時のログか `output/access-link.txt` の研究室用リンクを、Slackのチャンネル上部に置く。

以前のデモ資料3件は原稿として残る。Slackのスレッドにひも付いていないため、ランダム遷移の対象にはなるが、コメントのボタンは出ない。不要なら反映の前に消す。
