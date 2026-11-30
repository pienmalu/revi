// Slack とのやりとりの土台。送り先の用意、メッセージの部品、名前の引き方。
import { WebClient, type KnownBlock } from "@slack/web-api";
import { config } from "../config";

let client: WebClient | undefined;
let auth: Promise<{ botUserId?: string }> | undefined;

export function slack() {
  if (client) return client;
  if (!config.slackBotToken) throw new Error("SLACK_BOT_TOKEN が未設定です");
  return (client = new WebClient(config.slackBotToken));
}

/** テストで、Slack へ送らない代わりの送り先に差し替える */
export function useSlackClient(fake: unknown) {
  client = fake as WebClient;
  auth = undefined;
}

/** ボット自身の ID（一度だけ引く） */
export function botInfo() {
  auth ??= slack()
    .auth.test()
    .then((r) => ({ botUserId: r.user_id }))
    .catch((err) => {
      auth = undefined;
      throw err;
    });
  return auth;
}

/** 著者一覧に出す名前。プロフィールの氏名を使い、未設定のときだけ表示名にする */
export async function realName(userId: string) {
  try {
    const { user } = await slack().users.info({ user: userId });
    const p = user?.profile;
    return p?.real_name || p?.display_name || user?.name || userId;
  } catch {
    return userId;
  }
}

// ---------- メッセージの部品 ----------

type Button = Record<string, unknown>;

const plain = (t: string) => ({ type: "plain_text", text: t, emoji: true });

export const linkButton = (label: string, url: string): Button => ({
  type: "button",
  text: plain(label),
  url,
  action_id: "open",
  style: "primary",
});

export const actionButton = (
  label: string,
  actionId: string,
  value: string,
  confirm: { title: string; body: string; ok: string },
): Button => ({
  type: "button",
  text: plain(label),
  action_id: actionId,
  value,
  confirm: {
    title: plain(confirm.title),
    text: plain(confirm.body),
    confirm: plain(confirm.ok),
    deny: plain("やめる"),
  },
});

const blocks = (message: string, buttons: Button[]) =>
  [
    { type: "section", text: { type: "mrkdwn", text: message } },
    ...(buttons.length ? [{ type: "actions", elements: buttons }] : []),
  ] as KnownBlock[];

export async function post(
  channel: string,
  threadTs: string,
  message: string,
  buttons: Button[] = [],
) {
  return slack().chat.postMessage({
    channel,
    thread_ts: threadTs,
    text: message,
    blocks: blocks(message, buttons),
  });
}

/** ボタンを押したメッセージを、結果の文面に置き換える */
export async function replace(
  where: { channel?: string; ts?: string },
  message: string,
) {
  if (!where.channel || !where.ts) return;
  await slack().chat.update({
    channel: where.channel,
    ts: where.ts,
    text: message,
    blocks: blocks(message, []),
  });
}
