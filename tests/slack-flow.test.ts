// Slack から PDF が届いてから、返信・取り消しまで（Slack へは送らず、代わりの送り先で確かめる）
import "./setup";
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import * as db from "../app/lib/repo";
import { useSlackClient } from "../app/lib/slack/core";
import { handleEvent, handleInteraction } from "../app/lib/slack/handlers";
import { makePdf, paper } from "./pdf";

type Call = { method: string; args: Record<string, unknown> };
let calls: Call[] = [];
let failPermalink = false;
const names: Record<string, { real_name?: string; display_name?: string }> = {
  UHANA: { real_name: "見本 花", display_name: "hana" },
  UTARO: { real_name: "", display_name: "taro" },
  USATO: { real_name: "佐藤 葵" },
};
const record =
  <T>(method: string, result: (args: Record<string, unknown>) => T) =>
  async (args: Record<string, unknown>) => {
    calls.push({ method, args });
    return result(args);
  };

before(() => {
  useSlackClient({
    auth: { test: async () => ({ user_id: "UBOT" }) },
    users: {
      info: async ({ user }: { user: string }) => ({
        user: { name: user, profile: names[user] },
      }),
    },
    files: {
      info: record("files.info", ({ file }) => ({
        file: {
          id: file,
          name: `${String(file)}.pdf`,
          filetype: "pdf",
          url_private_download: "https://files.slack.test/x.pdf",
        },
      })),
    },
    chat: {
      postMessage: record("postMessage", () => ({ ts: "9999.0001" })),
      postEphemeral: record("postEphemeral", () => ({})),
      update: record("update", () => ({})),
      getPermalink: record("getPermalink", ({ channel, message_ts }) => {
        if (failPermalink) throw new Error("permalink");
        return {
          permalink: `https://lab.slack.com/archives/${channel}/p${message_ts}`,
        };
      }),
    },
  });
});

beforeEach(() => {
  calls = [];
  failPermalink = false;
});

let n = 0;
/** PDF を1つ添えた投稿のイベント。ダウンロード先は fetch を差し替えて返す */
function post(o: {
  text: string;
  channelType?: string;
  user?: string;
  thread?: string;
}) {
  const id = `F${++n}`;
  const pdf = makePdf([`Flow Paper ${n}`, ...paper(40)]);
  globalThis.fetch = (async () =>
    new Response(new Uint8Array(pdf))) as typeof fetch;
  return {
    id,
    event: {
      type: "message",
      channel: "CPUBLIC",
      channel_type: o.channelType ?? "channel",
      ts: `${2000 + n}.0`,
      thread_ts: o.thread,
      user: o.user ?? "UHANA",
      text: o.text,
      files: [
        {
          id,
          name: `flow-${n}.pdf`,
          filetype: "pdf",
          url_private_download: "https://files.slack.test/x.pdf",
        },
      ],
    },
  };
}
const sent = (method: string) => calls.filter((c) => c.method === method);

test("ボットへのメンションが無い PDF は登録しない", async () => {
  const { id, event } = post({ text: "資料です <@UTARO>" });
  await handleEvent(event);
  assert.equal(await db.findVersionBySlackFile(id), undefined);
  assert.equal(calls.length, 0);
});

test("種類が省かれた添付（check_file_info）は、files.info で引き直して登録する", async () => {
  const { id, event } = post({ text: "<@UBOT>" });
  event.files = [
    { id, mode: "file_access", file_access: "check_file_info" },
  ] as unknown as typeof event.files;
  await handleEvent(event);
  assert.ok(await db.findVersionBySlackFile(id));
  assert.equal(sent("files.info").length, 1);
});

test("非公開チャンネルでは登録せず、公開チャンネルで投稿し直すよう返す", async () => {
  const { id, event } = post({ text: "<@UBOT>", channelType: "group" });
  await handleEvent(event);
  assert.equal(await db.findVersionBySlackFile(id), undefined);
  const [reply] = sent("postMessage");
  assert.match(String(reply.args.text), /公開チャンネル/);
  assert.equal(reply.args.thread_ts, event.ts);
});

test("登録すると、著者は送信者・メンション順の氏名になり、鍵つきの直リンクを返す", async () => {
  const { id, event } = post({
    text: "<@UBOT> <@UTARO> <@USATO> お願いします",
  });
  await handleEvent(event);
  const version = (await db.findVersionBySlackFile(id))!;
  const document = (await db.getDocument(version.document_id))!;
  assert.deepEqual(document.authors, [
    { slack_user_id: "UHANA", name: "見本 花" },
    // 氏名が未設定のときだけ表示名
    { slack_user_id: "UTARO", name: "taro" },
    { slack_user_id: "USATO", name: "佐藤 葵" },
  ]);
  assert.equal(version.slack_user_id, "UHANA");

  const [reply] = sent("postMessage");
  assert.equal(reply.args.thread_ts, event.ts, "投稿元のスレッドに返す");
  const buttons = (
    reply.args.blocks as {
      elements?: { url?: string; action_id: string; value?: string }[];
    }[]
  )[1].elements!;
  assert.match(buttons[0].url!, new RegExp(`/d/${document.id}\\?k=.+`));
  assert.deepEqual(
    [buttons[1].action_id, buttons[1].value],
    ["undo_version", version.id],
  );
  // 「Slack でコメントする」は、ボットの返信へのリンク（スレッドが開く）
  assert.equal(
    version.thread_url,
    "https://lab.slack.com/archives/CPUBLIC/p9999.0001",
  );

  // 同じイベントが送り直されても、二重に登録しない
  calls = [];
  await handleEvent(event);
  assert.equal(calls.length, 0);
});

test("スレッドへのリンクが取れなくても、登録は成功として扱う", async () => {
  failPermalink = true;
  const { id, event } = post({ text: "<@UBOT>" });
  await handleEvent(event);
  const version = (await db.findVersionBySlackFile(id))!;
  assert.equal(version.thread_url, null);
  assert.equal(sent("postMessage").length, 1, "失敗の返信はしない");
});

test("「取り消す」は投稿した本人だけ。ほかの人が押しても版は残る", async () => {
  const { id, event } = post({ text: "<@UBOT>" });
  await handleEvent(event);
  const version = (await db.findVersionBySlackFile(id))!;
  const press = (user: string) =>
    handleInteraction({
      type: "block_actions",
      user: { id: user },
      channel: { id: "CPUBLIC" },
      message: { ts: "9999.0001", thread_ts: event.ts },
      actions: [{ action_id: "undo_version", value: version.id }],
    }).later!();

  calls = [];
  await press("UTARO");
  assert.ok(await db.getVersion(version.id));
  const [note] = sent("postEphemeral");
  assert.equal(note.args.user, "UTARO");
  assert.equal(note.args.thread_ts, event.ts, "スレッドの親を指す");
  assert.equal(sent("update").length, 0);

  await press("UHANA");
  assert.equal(await db.getVersion(version.id), undefined);
  assert.equal(await db.getDocument(version.document_id), undefined);
  assert.match(String(sent("update")[0].args.text), /取り消しました/);
});
