# 開発と公開

## コードの構成

| 場所                              | 役割                                                         |
| --------------------------------- | ------------------------------------------------------------ |
| `app/route.ts`                    | ランダム遷移 URL。鍵の確認、抽選、リダイレクト               |
| `app/d/[id]/page.tsx`             | パロディ論文ページ（書誌、Abstract、PDF）                    |
| `app/components/PaperPdf.tsx`     | PDF の全ページを縦に並べて描く（ブラウザで動く）             |
| `app/api/enter/[id]`              | 鍵つきの直リンクの入口。鍵をクッキーに移して論文ページへ送る |
| `app/api/versions/[id]/pdf`       | PDF の配信                                                   |
| `app/api/slack`                   | Slack のイベントとボタンの受け口                             |
| `app/api/cron/acm`                | 外の論文の候補を足す定期処理                                 |
| `app/lib/lottery.ts`              | 研究室内原稿枠と ACM 枠の抽選                                |
| `app/lib/acm.ts`                  | Crossref からの収集と対象条件                                |
| `app/lib/ingest.ts`、`analyze.ts` | PDF の解析、改訂版の判定、取り消し                           |
| `app/lib/slack/`                  | Slack への返信と、著者の決め方                               |
| `app/lib/access.ts`、`paper.ts`   | 研究室用の鍵と、鍵を確かめたうえでの原稿の読み出し           |
| `app/lib/repo.ts`、`db/`          | DB 操作、接続、スキーマの変更履歴                            |
| `app/lib/storage.ts`              | PDF の保存先の切り替えとファイルキーの検証                   |

原稿の中身を返す入口は `app/lib/paper.ts` の `loadPaper` と PDF の配信の2か所で、どちらも鍵を確かめる。
鍵なしで原稿を読める経路を増やさない。

機能はランダム遷移 URL と論文ページの2つに絞っている。迷ったときは足さない（[仕様](spec.md)）。

ローカルの実データは `data/`、秘密情報は `.env*` に保存し、Git に含めない。
`scripts/seed-samples.ts` は空のローカル DB に架空の原稿を作る。既存データを消す処理は含めない。

## 動作確認

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm build
```

自動テストは一時ファイルとメモリ内 DB を使い、実際の Slack と Crossref には接続しない。
本番の接続情報を渡さずに実行する。

鍵まわりを変えたときは、クッキーなしで次の3つが原稿の題名や本文を返さないことを確かめる。

```bash
curl -i http://localhost:3000/d/<原稿ID>
curl -iL -H "RSC: 1" http://localhost:3000/d/<原稿ID>
curl -i http://localhost:3000/api/versions/<版ID>/pdf
```

## 無料プランでの公開

Vercel Hobby でアプリを動かし、Neon Free に記録、非公開の Vercel Blob に PDF を保存する。
有料プランへの変更は行わない。無料枠を超えた場合はサービスの利用制限を受け入れる。

| 環境変数                | 用途                             |
| ----------------------- | -------------------------------- |
| `DATABASE_URL`          | Neon への接続                    |
| `BLOB_READ_WRITE_TOKEN` | 非公開 Blob へのアクセス         |
| `BASE_URL`              | 公開先の HTTPS URL               |
| `SLACK_BOT_TOKEN`       | ボットの認証                     |
| `SLACK_SIGNING_SECRET`  | Slack から届くリクエストの検証   |
| `CRON_SECRET`           | 定期処理の認証用に生成する合言葉 |

本番は Slack から直接受信するため、手元用の中継と `SLACK_APP_TOKEN` は不要。
[本番用の設定](../slack-manifest.yaml)の受信 URL を公開先に合わせる。

外の論文の候補は、[定期処理](../vercel.json)が1日1回（日本時間の午前3時）足す。
Vercel は設定済みの `CRON_SECRET` を認証ヘッダーに付けて呼び出す。
デプロイ直後は候補が空なので、最初の1回は手で呼ぶ（[本番環境](production.md)）。

DB の表を作る・変えるコマンドは次のとおり。
本番専用の環境に `DATABASE_URL` を渡し、ローカル開発用の設定は切り替えない。

```bash
pnpm exec drizzle-kit migrate
```

`0002_redesign` は、承認・提出・リマインド・業績・書き込み PDF・コメントの表と列を消す。元に戻せないので、適用の前に DB のバックアップを取る。
原稿と版は残し、著者は人の一覧から原稿の `authors` 列へ写す。
移行前の版には Slack スレッドへのリンクが無いため、論文ページに「Slack でコメントする」が出ない。新しい版を投稿すると出る。
Blob に残る書き込み PDF（`copies/`）と受領ファイル（`receipts/`）は、どこからも参照されなくなる。

`drizzle-kit generate` は列の増減が重なると対話で確認を求める。対話できない環境では `--custom` で空の SQL を作って手で書き、`meta/` のスナップショットを新しいスキーマに合わせる。

実際の保存先と手順は [本番環境](production.md) を参照。

Web の表示名は「れび」、英語表記とパッケージ名は「revi」。
Web のアイコンは `app/icon.png` を使う。
Slack のアイコンは管理画面の「Basic Information → Display Information」で同じ画像を設定する。

## モノレポへの移行

管理者の許可後に `apps/revi` へ移す。
`nislab-monorepo` も Next.js 16 と Drizzle を使っているが、pnpm は11系のため、依存関係とロックファイルを合わせる。
開発用ポート、Next.js の参照範囲、アプリ専用の公開先も設定する。

DB は当初アプリ内に置き、共有が必要になった時点で `packages/database` へ移す。
同じ Neon と Blob を使えばデータの転送は不要。
URL が変わる場合は Slack の受信先と `BASE_URL` を更新し、定期処理の実行元を一つにする。

Vercel Hobby は個人の非商用利用向けで、組織所有リポジトリへの直接の Git 連携には対応しない。
