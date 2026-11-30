export const config = {
  /** Slack に貼るリンクの起点。Vercel では本番のアドレスを自動で使う */
  baseUrl: (
    process.env.BASE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000")
  ).replace(/\/$/, ""),
  slackBotToken: process.env.SLACK_BOT_TOKEN?.trim(),
  // 管理画面から貼り付けたときに混ざる改行や空白は除く
  slackSigningSecret: (process.env.NODE_ENV !== "production"
    ? process.env.SLACK_DEV_SIGNING_SECRET || process.env.SLACK_SIGNING_SECRET
    : process.env.SLACK_SIGNING_SECRET
  )?.trim(),
  /** 定期処理（Vercel Cron）の合言葉 */
  cronSecret: process.env.CRON_SECRET,
};
