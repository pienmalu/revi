import { createHash } from "node:crypto";
import {
  analyzePdf,
  decodeFingerprint,
  encodeFingerprint,
  PdfReadError,
  similarity,
} from "./analyze";
import { IngestError } from "./errors";
import * as db from "./repo";
import { deleteFiles, pdfKey, putFile } from "./storage";

export { IngestError } from "./errors";

export type IngestResult = {
  document: db.DocumentRow;
  version: db.VersionRow;
  isNewDocument: boolean;
  /** 既存の版とファイルがまったく同じで、新しい版を作らなかった */
  duplicate: boolean;
};

// 本文の重なりの目安（analyze.ts の similarity）
const SAME_PAPER = 0.4; // jaccard がこれ以上なら同じ原稿の改訂版（4割書き換えで約 0.45、別の文章は 0.1 未満）
const SAME_IN_THREAD = 0.3; // 同じスレッドの原稿は、大幅に加筆した版も拾う（containment）

/**
 * PDF を保存し、新しい原稿か、既存の原稿の改訂版かを決める。
 * ファイル名や題名はよく変わるので、「誰が送ったか」と「本文がどれだけ似ているか」で決める。
 */
export async function ingestPdf(input: {
  buffer: Buffer;
  filename: string;
  /** PDF を投稿した人 */
  sender: string;
  /** 新しい原稿のときの著者（送信者、メンションされた人の順） */
  authors: db.Author[];
  slack: {
    channel: string;
    threadTs?: string;
    messageTs: string;
    fileId?: string;
  };
}): Promise<IngestResult> {
  if (input.buffer.subarray(0, 1024).indexOf("%PDF-") === -1)
    throw new IngestError("PDFではないファイルです");
  const analysis = await analyzePdf(input.buffer).catch((err) => {
    throw err instanceof PdfReadError ? new IngestError(err.message) : err;
  });
  const sha256 = createHash("sha256").update(input.buffer).digest("hex");
  const { channel, threadTs, messageTs, fileId } = input.slack;

  let document: db.DocumentRow | undefined = analysis.fingerprint
    ? await revisedDocument(analysis.fingerprint, {
        channel,
        threadTs,
        sender: input.sender,
      })
    : undefined;
  if (document) {
    const same = await db.findVersionBySha(document.id, sha256);
    if (same)
      return { document, version: same, isNewDocument: false, duplicate: true };
  }

  // 改訂版で題名を読めなかったときは、ファイル名にせず今の題名を引き継ぐ
  const title =
    analysis.title || document?.title || input.filename.replace(/\.pdf$/i, "");
  const isNewDocument = !document;
  // 保存できなかった PDF の行を DB に残さないよう、先にファイルを置く
  const versionId = db.newId();
  await putFile(pdfKey(versionId), input.buffer);
  document ??= await db.createDocument({
    // 同じ PDF の登録が重なっても、同じ原稿に集まるようにする
    id: createHash("sha256")
      .update(JSON.stringify([channel, sha256]))
      .digest("hex")
      .slice(0, 10),
    title,
    authors: input.authors,
    slackChannel: channel,
    slackThreadTs: threadTs ?? messageTs,
  });
  const { version, duplicate } = await db.addVersion({
    id: versionId,
    documentId: document.id,
    filename: input.filename,
    sha256,
    slackUserId: input.sender,
    slackFileId: fileId,
    slackTs: messageTs,
    title,
    abstract: analysis.abstract,
    fingerprint: analysis.fingerprint
      ? encodeFingerprint(analysis.fingerprint)
      : undefined,
  });
  if (duplicate) {
    await deleteFiles([pdfKey(versionId)]);
    return { document, version, isNewDocument: false, duplicate: true };
  }
  await db.setDocumentTitle(document.id, title);
  return {
    document: { ...document, title },
    version,
    isNewDocument,
    duplicate: false,
  };
}

/** 候補のうち、本文がいちばん似ていて基準を超える原稿 */
async function revisedDocument(
  fingerprint: Uint32Array,
  where: { channel: string; threadTs?: string; sender: string },
) {
  const candidates = await db.candidateDocuments(where);
  const byId = new Map(candidates.map((d) => [d.id, d]));
  let best: { document: db.Candidate; jaccard: number } | undefined;
  for (const v of await db.versionsForDocuments([...byId.keys()])) {
    if (!v.fingerprint) continue;
    const document = byId.get(v.document_id)!;
    const sim = similarity(fingerprint, decodeFingerprint(v.fingerprint));
    const same =
      sim.jaccard >= SAME_PAPER ||
      (document.in_thread && sim.containment >= SAME_IN_THREAD);
    if (same && (!best || sim.jaccard > best.jaccard))
      best = { document, jaccard: sim.jaccard };
  }
  return best?.document;
}

/**
 * 誤投稿の取り消し。その投稿で追加した版を消し、唯一の版だったら原稿ごと消す。
 * 取り消せるのは PDF を投稿した本人だけ。
 */
export async function undoVersion(versionId: string, slackUserId: string) {
  const version = await db.getVersion(versionId);
  if (!version) return { status: "gone" as const };
  if (version.slack_user_id !== slackUserId)
    return { status: "forbidden" as const };
  const document = (await db.getDocument(version.document_id))!;
  await db.deleteVersion(version.id);
  await deleteFiles([pdfKey(version.id)]);
  const latest = await db.latestVersion(document.id);
  if (!latest) await db.deleteDocument(document.id);
  else if (latest.title) await db.setDocumentTitle(document.id, latest.title);
  return { status: "done" as const, document, version };
}
