// 原稿の登録、改訂版の判定、取り消し
import "./setup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ingestPdf, undoVersion } from "../app/lib/ingest";
import * as db from "../app/lib/repo";
import { getFile, pdfKey } from "../app/lib/storage";
import { makePdf, paper, revise } from "./pdf";

let n = 0;
const send = (
  lines: string[],
  o: {
    sender?: string;
    channel?: string;
    thread?: string;
    authors?: string[];
  } = {},
) => {
  const sender = o.sender ?? "U_HANA";
  return ingestPdf({
    buffer: makePdf(lines),
    filename: `paper-${++n}.pdf`,
    sender,
    authors: [sender, ...(o.authors ?? [])].map((id) => ({
      slack_user_id: id,
      name: id,
    })),
    slack: {
      channel: o.channel ?? "C1",
      threadTs: o.thread,
      messageTs: `${1000 + n}.0`,
      fileId: `F${n}`,
    },
  });
};

test("新しい原稿は、送信者とメンションされた人の順で著者になる", async () => {
  const r = await send(["First Paper", ...paper(60)], {
    authors: ["U_TARO", "U_SATO"],
  });
  assert.equal(r.isNewDocument, true);
  assert.equal(r.document.title, "First Paper");
  assert.deepEqual(
    r.document.authors.map((a) => a.slack_user_id),
    ["U_HANA", "U_TARO", "U_SATO"],
  );
  assert.equal(r.version.number, 1);
  assert.ok(await getFile(pdfKey(r.version.id)));
});

test("本文が似ていれば同じ原稿の新しい版になり、著者は変えない", async () => {
  const lines = ["Revised Paper", ...paper(80)];
  const first = await send(lines, { authors: ["U_TARO"] });
  const second = await send(
    ["Revised Paper v2", ...revise(lines.slice(1), 0.2)],
    {
      authors: ["U_OTHER"],
    },
  );
  assert.equal(second.isNewDocument, false);
  assert.equal(second.document.id, first.document.id);
  assert.equal(second.version.number, 2);
  const stored = (await db.getDocument(first.document.id))!;
  assert.equal(stored.title, "Revised Paper v2");
  assert.deepEqual(
    stored.authors.map((a) => a.slack_user_id),
    ["U_HANA", "U_TARO"],
  );
});

test("共著者が投稿した改訂版も同じ原稿になる", async () => {
  const lines = ["Coauthored", ...paper(80)];
  const first = await send(lines, { authors: ["U_TARO"] });
  const byCoauthor = await send(
    ["Coauthored", ...revise(lines.slice(1), 0.2)],
    {
      sender: "U_TARO",
    },
  );
  assert.equal(byCoauthor.document.id, first.document.id);
});

test("著者でも送信者でもない人の似た PDF は、別の原稿になる", async () => {
  const lines = ["Borrowed", ...paper(80)];
  const first = await send(lines);
  const other = await send(["Borrowed", ...revise(lines.slice(1), 0.1)], {
    sender: "U_STRANGER",
  });
  assert.notEqual(other.document.id, first.document.id);
  const inThread = await send(["Borrowed", ...revise(lines.slice(1), 0.1)], {
    sender: "U_STRANGER2",
    thread: first.document.slack_thread_ts!,
  });
  assert.equal(
    inThread.document.id,
    first.document.id,
    "同じスレッドなら同じ原稿",
  );
});

test("改訂版をチャンネル直下に出したあと、そのスレッドで出した次の版も同じ原稿になる", async () => {
  const lines = ["New Thread", ...paper(80)];
  const first = await send(lines);
  const second = await send(["New Thread", ...revise(lines.slice(1), 0.1)]);
  assert.equal(second.document.id, first.document.id);
  const third = await send(["New Thread", ...revise(lines.slice(1), 0.1)], {
    sender: "U_STRANGER3",
    thread: second.version.slack_ts!,
  });
  assert.equal(third.document.id, first.document.id);
});

test("改訂版で題名を読めなかったときは、前の題名を引き継ぐ", async () => {
  const lines = ["Kept Title", ...paper(80)];
  const first = await send(lines);
  // 1ページ目に文字が無い PDF（スキャンした表紙など）では題名を読めない
  const blank = Array<string>(45).fill(" ");
  const untitled = await send([...blank, ...revise(lines.slice(1), 0.2)]);
  assert.equal(untitled.document.id, first.document.id);
  assert.equal(untitled.document.title, "Kept Title");
  const third = await send([...blank, ...revise(lines.slice(1), 0.25)]);
  assert.equal((await undoVersion(third.version.id, "U_HANA")).status, "done");
  assert.equal((await db.getDocument(first.document.id))!.title, "Kept Title");
});

test("別のチャンネルの原稿とは比べない", async () => {
  const lines = ["Channels", ...paper(80)];
  const first = await send(lines);
  const elsewhere = await send(lines, { channel: "C2" });
  assert.notEqual(elsewhere.document.id, first.document.id);
});

test("同じファイルは新しい版にしない", async () => {
  const lines = ["Same File", ...paper(60)];
  const first = await send(lines);
  const again = await send(lines);
  assert.equal(again.duplicate, true);
  assert.equal(again.version.id, first.version.id);
});

test("取り消せるのは投稿した本人だけ。唯一の版なら原稿ごと消える", async () => {
  const lines = ["Undo Me", ...paper(80)];
  const first = await send(lines);
  const second = await send(["Undo Me Twice", ...revise(lines.slice(1), 0.2)]);
  assert.equal(
    (await undoVersion(second.version.id, "U_TARO")).status,
    "forbidden",
  );
  assert.ok(await db.getVersion(second.version.id));

  assert.equal((await undoVersion(second.version.id, "U_HANA")).status, "done");
  assert.equal(await getFile(pdfKey(second.version.id)), undefined);
  assert.equal((await db.getDocument(first.document.id))!.title, "Undo Me");

  assert.equal((await undoVersion(first.version.id, "U_HANA")).status, "done");
  assert.equal(await db.getDocument(first.document.id), undefined);
  assert.equal((await undoVersion(first.version.id, "U_HANA")).status, "gone");
});

test("PDF ではないファイルは断る", async () => {
  await assert.rejects(
    ingestPdf({
      buffer: Buffer.from("hello"),
      filename: "a.pdf",
      sender: "U",
      authors: [],
      slack: { channel: "C1", messageTs: "1.0" },
    }),
    /PDFではない/,
  );
});
