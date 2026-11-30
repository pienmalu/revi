// データベースの表（docs/spec.md の 6 章）。
// 日時は ISO 形式の文字列（"2026-09-24T01:23:45.678Z"）で持つ。

import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
} from "drizzle-orm/pg-core";

/** 著者。Slack のアカウントと、登録したときの氏名 */
export type Author = { slack_user_id: string | null; name: string };

/** 原稿。版（versions）を1つ以上持つ */
export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    /** いちばん新しい版の題名 */
    title: text("title").notNull(),
    /** 最初に登録したときに決める（送信者、メンションされた人の順） */
    authors: jsonb("authors").$type<Author[]>().notNull().default([]),
    slack_channel: text("slack_channel"),
    slack_thread_ts: text("slack_thread_ts"),
    created_at: text("created_at").notNull(),
  },
  (t) => [index("documents_thread").on(t.slack_channel, t.slack_thread_ts)],
);

export const versions = pgTable(
  "versions",
  {
    id: text("id").primaryKey(),
    document_id: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    filename: text("filename").notNull(),
    sha256: text("sha256").notNull(),
    /** PDF を投稿した人 */
    slack_user_id: text("slack_user_id"),
    slack_file_id: text("slack_file_id"),
    /** PDF が投稿された Slack のメッセージ */
    slack_ts: text("slack_ts"),
    /** 投稿したスレッドへのリンク（「Slack でコメントする」の行き先） */
    thread_url: text("thread_url"),
    /** PDF から読んだ題名・アブストラクト・本文の指紋（analyze.ts） */
    title: text("title"),
    abstract: text("abstract"),
    fingerprint: text("fingerprint"),
    created_at: text("created_at").notNull(),
  },
  (t) => [
    unique("versions_number").on(t.document_id, t.number),
    unique("versions_document_sha").on(t.document_id, t.sha256),
    index("versions_slack_file").on(t.slack_file_id),
  ],
);

/** ランダム遷移 URL の行き先にする、外の論文の候補 */
export const acm_papers = pgTable("acm_papers", {
  doi: text("doi").primaryKey(),
  title: text("title").notNull(),
  /** 会議名または誌名 */
  venue: text("venue").notNull(),
  year: integer("year"),
  pages: integer("pages").notNull(),
  fetched_at: text("fetched_at").notNull(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export type DocumentRow = typeof documents.$inferSelect;
export type VersionRow = typeof versions.$inferSelect;
export type AcmPaperRow = typeof acm_papers.$inferSelect;
