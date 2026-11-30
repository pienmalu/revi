// サーバーが起動したときに一度だけ動く。
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { labUrl } = await import("./app/lib/access");
  const { collectAcmPapers } = await import("./app/lib/acm");
  const db = await import("./app/lib/repo");
  try {
    // 研究室用のランダム遷移 URL（Slack のチャンネル上部に置く）
    console.log(`[revi] 研究室用のリンク: ${await labUrl()}`);
    // デプロイ直後は外の論文の候補が空なので、最初の収集をここで行う
    if ((await db.countAcmPapers()) === 0)
      console.log(`[revi] 外の論文を ${await collectAcmPapers()} 件集めました`);
  } catch (err) {
    console.error("[revi] 起動時の準備に失敗しました", err);
  }
}
