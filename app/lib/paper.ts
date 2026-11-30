// パロディ論文ページに出す書誌（docs/spec.md の 6 章）。
import { cookies } from "next/headers";
import { forbidden, notFound } from "next/navigation";
import { cache } from "react";
import { KEY_COOKIE, keyMatches } from "./access";
import * as db from "./repo";

/**
 * 原稿と最新の版。研究室用の鍵を覚えていないブラウザには何も返さず 403 にする。
 * ページ本体と <title> の両方がここを通る。
 */
export const loadPaper = cache(async (id: string) => {
  if (!(await keyMatches((await cookies()).get(KEY_COOKIE)?.value)))
    forbidden();
  const document = await db.getDocument(id);
  const version = document && (await db.latestVersion(document.id));
  if (!document || !version) notFound();
  return { document, version };
});

/** 実在しない DOI 風の表記。接頭辞が数字でないので、本物の DOI にはならない */
export const doiLike = (documentId: string, versionNumber: number) =>
  `10.revi/${documentId}.v${versionNumber}`;

/** "30 November 2026"（日本時間） */
export const publishedDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Tokyo",
  }).format(new Date(iso));

const AVATAR_HUES = [12, 38, 152, 196, 222, 268, 328];

/** 著者の丸いしるし。名前の頭文字と、名前から決まる色 */
export function avatarOf(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return {
    initial: [...name.trim()][0]?.toUpperCase() ?? "",
    hue: AVATAR_HUES[hash % AVATAR_HUES.length],
  };
}
