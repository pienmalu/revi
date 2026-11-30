// Slack から届くもの（イベント・ボタン）の振り分け。
// 受け方（Vercel で HTTP で受けるか、手元で Socket Mode で受けるか）には関係なく動く。
import { botInfo, post, slack } from "./core";
import {
  handlePdf,
  onUndo,
  reportFailure,
  type ActionBody,
  type SlackFile,
} from "./pdf";

type MessageEvent = {
  type: string;
  channel: string;
  /** "channel"（公開）| "group"（非公開）| "im" | "mpim" */
  channel_type?: string;
  ts: string;
  thread_ts?: string;
  user?: string;
  bot_id?: string;
  text?: string;
  files?: SlackFile[];
};

/** 本文でメンションされた人。ボット自身を除き、メンション順で重複なし */
export function mentionsIn(text: string, botUserId: string) {
  const ids = [...text.matchAll(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g)].map(
    (m) => m[1],
  );
  return [...new Set(ids)].filter((id) => id !== botUserId);
}

const isPdf = (f: SlackFile) =>
  f.filetype === "pdf" || f.mimetype === "application/pdf";

/**
 * イベントに付いてくるファイルは、種類などが省かれていることがある
 * （file_access: "check_file_info"）。そのときは files.info で引き直す。
 */
async function withDetails(file: SlackFile): Promise<SlackFile> {
  if (file.filetype || file.mimetype) return file;
  const { file: info } = await slack().files.info({ file: file.id });
  return { ...file, ...(info as SlackFile) };
}

/** Events API のイベント（event_callback の event） */
export async function handleEvent(event: MessageEvent) {
  if (event.type !== "message" || event.bot_id || !event.user) return;
  if (!event.files?.length) return;
  // 関係のない添付も多いので、ボットをメンションしたときだけ登録する
  const { botUserId } = await botInfo();
  const text = event.text ?? "";
  if (!botUserId || !text.includes(`<@${botUserId}`)) {
    // メンションしたのに何も返らないときの手がかり（別のボットのトークンになっていないか）
    if (text.includes("<@"))
      console.log(
        `[slack] このボット（${botUserId}）へのメンションが無いので登録しません: ${mentionsIn(text, "").join(",")}`,
      );
    return;
  }
  const files = await Promise.all(event.files.map(withDetails));
  const pdfs = files.filter(isPdf);
  if (!pdfs.length) {
    console.log(
      `[slack] PDF が添付されていません: ${files.map((f) => f.filetype ?? f.mimetype ?? "?").join(",")}`,
    );
    return;
  }
  // コメントは登録したスレッドで受けるので、研究室の全員が見られる公開チャンネルに限る
  if (event.channel_type !== "channel") {
    await post(
      event.channel,
      event.thread_ts ?? event.ts,
      "原稿は公開チャンネルで投稿し直してください。非公開のチャンネルでは登録しません。",
    );
    return;
  }
  const where = {
    channel: event.channel,
    ts: event.ts,
    thread_ts: event.thread_ts,
    user: event.user,
    mentions: mentionsIn(text, botUserId),
  };
  for (const file of pdfs)
    await handlePdf(file, where).catch((err) =>
      reportFailure(file, where, err),
    );
}

export type Interaction = ActionBody & {
  type: string;
  actions?: { action_id: string; value?: string }[];
};

/**
 * ボタンの操作。Slack には3秒以内に返事をする決まりがあるので、
 * 返したあとに続ける処理（later）を返す。
 */
export function handleInteraction(payload: Interaction): {
  later?: () => Promise<void>;
} {
  const action =
    payload.type === "block_actions" ? payload.actions?.[0] : undefined;
  // URL のボタン（open）でも操作が届くが、することは無い
  if (action?.action_id !== "undo_version" || !action.value) return {};
  const versionId = action.value;
  return { later: () => onUndo(payload, versionId) };
}
