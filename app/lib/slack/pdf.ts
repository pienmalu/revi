// Slack に送られた PDF の登録と、誤投稿の取り消し。
import { labUrl } from "../access";
import { config } from "../config";
import { IngestError, ingestPdf, undoVersion } from "../ingest";
import * as db from "../repo";
import {
  actionButton,
  linkButton,
  post,
  realName,
  replace,
  slack,
} from "./core";

export type SlackFile = {
  id: string;
  name?: string;
  filetype?: string;
  mimetype?: string;
  size?: number;
  url_private_download?: string;
};

export type SlackMessage = {
  channel: string;
  ts: string;
  thread_ts?: string;
  user: string;
  /** 本文でメンションされた人（ボット自身を除く、メンション順） */
  mentions: string[];
};

// 無料枠の Blob（容量1GB）と関数のメモリに収まるよう、論文として大きすぎるものは断る
const MAX_MB = 30;
const MAX_BYTES = MAX_MB * 1024 * 1024;

async function download(file: SlackFile) {
  // 大きなファイルなどでは、イベントにダウンロード先が付いてこないことがある
  const info = file.url_private_download
    ? file
    : ((await slack().files.info({ file: file.id })).file as SlackFile);
  if (!info?.url_private_download)
    throw new Error("ダウンロード先が分かりません");
  if ((info.size ?? 0) > MAX_BYTES)
    throw new IngestError(`${MAX_MB}MB より大きい PDF は登録できません`);
  const res = await fetch(info.url_private_download, {
    headers: { Authorization: `Bearer ${config.slackBotToken}` },
  });
  if (!res.ok)
    throw new Error(`PDFのダウンロードに失敗しました: ${res.status}`);
  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    name: info.name ?? file.name ?? "untitled.pdf",
  };
}

/** 著者一覧。送信者を先頭に、メンションされた人をメンション順に続ける */
async function authorsOf(msg: SlackMessage): Promise<db.Author[]> {
  const ids = [...new Set([msg.user, ...msg.mentions])];
  return Promise.all(
    ids.map(async (id) => ({ slack_user_id: id, name: await realName(id) })),
  );
}

export async function handlePdf(file: SlackFile, msg: SlackMessage) {
  // 再送イベントの二重登録を防ぐ
  if (await db.findVersionBySlackFile(file.id)) return;
  const { buffer, name } = await download(file);
  const { document, version, duplicate } = await ingestPdf({
    buffer,
    filename: name,
    sender: msg.user,
    authors: await authorsOf(msg),
    slack: {
      channel: msg.channel,
      threadTs: msg.thread_ts,
      messageTs: msg.ts,
      fileId: file.id,
    },
  });
  const here = msg.thread_ts ?? msg.ts;
  const open = linkButton(
    "論文ページを開く",
    await labUrl(`/d/${document.id}`),
  );
  if (duplicate) {
    await post(msg.channel, here, `*${document.title}* は登録済みです。`, [
      open,
    ]);
    return;
  }
  const reply = await post(
    msg.channel,
    here,
    `📄 *${document.title}*${version.number > 1 ? `（v${version.number}）` : ""}`,
    [
      open,
      actionButton("取り消す", "undo_version", version.id, {
        title: "登録を取り消しますか？",
        body: "この投稿で追加した版を消します。Slack 上の PDF はそのまま残ります。",
        ok: "取り消す",
      }),
    ],
  );
  // 「Slack でコメントする」の行き先。スレッド内の投稿へのリンクは、スレッドを開く。
  // 取れなくても登録は済んでいるので、失敗として扱わない（ボタンが出ないだけ）
  if (!reply.ts) return;
  try {
    const { permalink } = await slack().chat.getPermalink({
      channel: msg.channel,
      message_ts: reply.ts,
    });
    if (permalink) await db.setThreadUrl(version.id, permalink);
  } catch (err) {
    console.error("[slack] スレッドへのリンクを取れませんでした", err);
  }
}

export async function reportFailure(
  file: SlackFile,
  where: SlackMessage,
  err: unknown,
) {
  console.error("[slack] PDF の登録に失敗しました", err);
  const reason =
    err instanceof IngestError ? err.message : "サーバーで問題が起きました";
  await post(
    where.channel,
    where.thread_ts ?? where.ts,
    `⚠️ 「${file.name ?? "PDF"}」を登録できませんでした（${reason}）。`,
  ).catch(() => {});
}

export type ActionBody = {
  user: { id: string };
  channel?: { id: string };
  message?: { ts: string; thread_ts?: string };
  container?: { channel_id?: string; message_ts?: string };
};

export async function onUndo(b: ActionBody, versionId: string) {
  const where = {
    channel: b.channel?.id ?? b.container?.channel_id,
    ts: b.message?.ts ?? b.container?.message_ts,
  };
  const result = await undoVersion(versionId, b.user.id);
  if (result.status === "forbidden") {
    if (where.channel)
      await slack().chat.postEphemeral({
        channel: where.channel,
        user: b.user.id,
        // 返信そのものではなく、スレッドの親を指す
        thread_ts: b.message?.thread_ts ?? where.ts,
        text: "取り消せるのは、PDF を投稿した本人だけです。",
      });
    return;
  }
  await replace(
    where,
    result.status === "done"
      ? `↩️ *${result.document.title}* の登録を取り消しました。`
      : "この登録はすでに取り消されています。",
  );
}
