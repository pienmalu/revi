// サーバーが起動したときに一度だけ動く。
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { labUrl } = await import("./app/lib/access");
  try {
    // 研究室用のランダム遷移 URL（Slack のチャンネル上部に置く）
    console.log(`[revi] 研究室用のリンク: ${await labUrl()}`);
  } catch (err) {
    console.error("[revi] 研究室用のリンクを作れませんでした", err);
  }
}
