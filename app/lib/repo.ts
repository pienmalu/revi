// 原稿、版、外の論文の候補、設定のDB操作。

import { randomBytes } from "node:crypto";
import { desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import {
  acm_papers,
  documents,
  getDb,
  settings,
  versions,
  type AcmPaperRow,
  type Author,
  type DocumentRow,
  type VersionRow,
} from "@/db";

export type { AcmPaperRow, Author, DocumentRow, VersionRow };

const now = () => new Date().toISOString();
export const newId = () => randomBytes(6).toString("base64url");

/** 生の SQL を投げて、行だけを返す（neon-http と PGlite で返り値の形がそろうように） */
async function rows<T>(query: SQL): Promise<T[]> {
  const db = await getDb();
  const result = (await db.execute(query)) as unknown as { rows: T[] };
  return result.rows;
}

// ---------- 原稿 ----------

/** 同じ ID の登録が重なっても、先に入ったほうを返す */
export async function createDocument(input: {
  id: string;
  title: string;
  authors: Author[];
  slackChannel?: string;
  slackThreadTs?: string;
}) {
  const db = await getDb();
  await db
    .insert(documents)
    .values({
      id: input.id,
      title: input.title,
      authors: input.authors,
      slack_channel: input.slackChannel ?? null,
      slack_thread_ts: input.slackThreadTs ?? null,
      created_at: now(),
    })
    .onConflictDoNothing();
  return (await getDocument(input.id))!;
}

export async function getDocument(id: string) {
  const db = await getDb();
  const [row] = await db.select().from(documents).where(eq(documents.id, id));
  return row;
}

export async function setDocumentTitle(id: string, title: string) {
  const db = await getDb();
  await db.update(documents).set({ title }).where(eq(documents.id, id));
}

export async function deleteDocument(id: string) {
  const db = await getDb();
  await db.delete(documents).where(eq(documents.id, id));
}

export type Candidate = DocumentRow & { in_thread: boolean };

/**
 * 改訂版かどうかを比べる相手。同じスレッドの原稿と、
 * 同じチャンネルで送信者が過去に投稿したか著者に含まれる原稿。
 * 同じスレッドには、改訂版をチャンネル直下に投稿してできたスレッドも含める。
 */
export async function candidateDocuments(input: {
  channel: string;
  threadTs?: string;
  sender: string;
}): Promise<Candidate[]> {
  const thread = input.threadTs ?? null;
  const asAuthor = JSON.stringify([{ slack_user_id: input.sender }]);
  const inThread = sql`(${thread}::text IS NOT NULL
    AND (d.slack_thread_ts = ${thread}
      OR EXISTS (SELECT 1 FROM versions t
                 WHERE t.document_id = d.id AND t.slack_ts = ${thread})))`;
  const list = await rows<Candidate>(
    sql`SELECT d.*, ${inThread} AS in_thread
     FROM documents d
     WHERE d.slack_channel = ${input.channel}
       AND (${inThread}
         OR d.authors @> ${asAuthor}::jsonb
         OR EXISTS (SELECT 1 FROM versions v
                    WHERE v.document_id = d.id AND v.slack_user_id = ${input.sender}))`,
  );
  return list.map((d) => ({ ...d, in_thread: Boolean(d.in_thread) }));
}

/** ランダム遷移 URL の抽選に入る原稿。最後の版が since より後に投稿されたもの */
export async function documentIdsActiveSince(since: string) {
  const list = await rows<{ document_id: string }>(
    sql`SELECT document_id FROM versions GROUP BY document_id
        HAVING MAX(created_at) >= ${since} ORDER BY document_id`,
  );
  return list.map((r) => r.document_id);
}

// ---------- 版 ----------

export async function addVersion(input: {
  id: string;
  documentId: string;
  filename: string;
  sha256: string;
  slackUserId?: string;
  slackFileId?: string;
  slackTs?: string;
  title?: string;
  abstract?: string;
  fingerprint?: string;
}) {
  const db = await getDb();
  // 同じ版番号で競合したら、最新の番号を取り直す。
  for (let attempt = 0; attempt < 20; attempt++) {
    const existing = await findVersionBySha(input.documentId, input.sha256);
    if (existing) return { version: existing, duplicate: true };
    const [next] = await rows<{ next: number }>(
      sql`SELECT COALESCE(MAX(number), 0) + 1 AS next FROM versions WHERE document_id = ${input.documentId}`,
    );
    const [row] = await db
      .insert(versions)
      .values({
        id: input.id,
        document_id: input.documentId,
        number: Number(next.next),
        filename: input.filename,
        sha256: input.sha256,
        slack_user_id: input.slackUserId ?? null,
        slack_file_id: input.slackFileId ?? null,
        slack_ts: input.slackTs ?? null,
        title: input.title ?? null,
        abstract: input.abstract ?? null,
        fingerprint: input.fingerprint ?? null,
        created_at: now(),
      })
      .onConflictDoNothing()
      .returning();
    if (row) return { version: row, duplicate: false };
  }
  throw new Error("版の登録が混み合っています。もう一度送ってください");
}

export async function getVersion(id: string) {
  const db = await getDb();
  const [row] = await db.select().from(versions).where(eq(versions.id, id));
  return row;
}

export async function latestVersion(documentId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(versions)
    .where(eq(versions.document_id, documentId))
    .orderBy(desc(versions.number))
    .limit(1);
  return row;
}

export async function versionsForDocuments(documentIds: string[]) {
  if (!documentIds.length) return [];
  const db = await getDb();
  return db
    .select()
    .from(versions)
    .where(inArray(versions.document_id, documentIds));
}

export async function findVersionBySha(documentId: string, sha256: string) {
  const [row] = await rows<VersionRow>(
    sql`SELECT * FROM versions WHERE document_id = ${documentId} AND sha256 = ${sha256} LIMIT 1`,
  );
  return row;
}

export async function findVersionBySlackFile(slackFileId: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(versions)
    .where(eq(versions.slack_file_id, slackFileId))
    .limit(1);
  return row;
}

export async function setThreadUrl(versionId: string, threadUrl: string) {
  const db = await getDb();
  await db
    .update(versions)
    .set({ thread_url: threadUrl })
    .where(eq(versions.id, versionId));
}

export async function deleteVersion(id: string) {
  const db = await getDb();
  await db.delete(versions).where(eq(versions.id, id));
}

// ---------- 外の論文の候補 ----------

export async function addAcmPapers(papers: Omit<AcmPaperRow, "fetched_at">[]) {
  if (!papers.length) return 0;
  const db = await getDb();
  const fetched_at = now();
  const added = await db
    .insert(acm_papers)
    .values(papers.map((p) => ({ ...p, fetched_at })))
    .onConflictDoNothing()
    .returning({ doi: acm_papers.doi });
  return added.length;
}

export async function countAcmPapers() {
  const [r] = await rows<{ n: number }>(
    sql`SELECT COUNT(*) AS n FROM acm_papers`,
  );
  return Number(r.n);
}

/** 候補から等確率で1本。offset は 0 以上 1 未満の乱数で決める */
export async function acmPaperAt(position: number) {
  const total = await countAcmPapers();
  if (!total) return undefined;
  const db = await getDb();
  const [row] = await db
    .select()
    .from(acm_papers)
    .orderBy(acm_papers.doi)
    .limit(1)
    .offset(Math.min(total - 1, Math.floor(position * total)));
  return row;
}

// ---------- 設定 ----------

export async function getSetting(key: string) {
  const db = await getDb();
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row?.value;
}

/** 初回アクセスが並行しても、一つの鍵だけを採用する。 */
export async function getOrCreateSetting(key: string, value: string) {
  const database = await getDb();
  await database.insert(settings).values({ key, value }).onConflictDoNothing();
  return (await getSetting(key))!;
}

export async function setSetting(key: string, value: string) {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}
