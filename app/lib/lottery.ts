// ランダム遷移 URL の抽選（docs/spec.md の 4 章）。
// 外の論文は研究室内の原稿より桁違いに多いので、まず枠を選び、次に枠の中から等確率で1本を選ぶ。
import * as db from "./repo";

export const ACM_HOME = "https://dl.acm.org/";
const SHARE_PER_DOCUMENT = 0.1; // 研究室内原稿枠の確率。原稿1本につき
const SHARE_MAX = 0.3; // 合計の上限
const ACTIVE_DAYS = 90; // 最後の版がこの日数以内に投稿された原稿だけを対象にする

export type Draw = { kind: "lab"; id: string } | { kind: "acm" };

/** labIds は抽選の対象になる原稿。random は 0 以上 1 未満の乱数 */
export function draw(labIds: string[], random: () => number): Draw {
  const share = Math.min(SHARE_MAX, labIds.length * SHARE_PER_DOCUMENT);
  if (random() >= share) return { kind: "acm" };
  return { kind: "lab", id: labIds[Math.floor(random() * labIds.length)] };
}

/** 遷移先。研究室用の鍵が無ければ、研究室内の原稿は対象から外す */
export async function destination(
  hasKey: boolean,
  random: () => number = Math.random,
  now = Date.now(),
): Promise<string> {
  const labIds = hasKey
    ? await db.documentIdsActiveSince(
        new Date(now - ACTIVE_DAYS * 86_400_000).toISOString(),
      )
    : [];
  const picked = draw(labIds, random);
  if (picked.kind === "lab") return `/d/${picked.id}`;
  const paper = await db.acmPaperAt(random());
  return paper ? `https://dl.acm.org/doi/${paper.doi}` : ACM_HOME;
}
