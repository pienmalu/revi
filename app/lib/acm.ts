// 外の論文の候補集め（docs/spec.md の 4 章「外部論文の対象条件」）。
// 1日1回 Crossref から ACM の論文を無作為に取り、条件に合うものを acm_papers に貯める。
import * as db from "./repo";

const PREFIX = "10.1145";
const SAMPLE = 100; // Crossref が1回で返す上限
const MIN_PAGES = 4; // セッションの見出しや短い要旨を外す
// 論文誌は、誌名が次のどれかで始まるものだけ（ニュースレターや会誌を混ぜない）
const JOURNALS = [
  "Proceedings of the ACM on",
  "ACM Transactions on",
  "ACM Journal",
  "Journal of the ACM",
  "ACM Computing Surveys",
];

export type CrossrefWork = {
  DOI?: string;
  type?: string;
  title?: string[];
  "container-title"?: string[];
  page?: string;
  issued?: { "date-parts"?: (number | null)[][] };
};

/** ページ欄が範囲のときだけページ数を返す（"446-451" → 6、"12:1-12:28" → 28） */
export function pageCount(page: string | undefined) {
  const m = page?.trim().match(/^(?:\d+:)?(\d+)\s*[-–—]+\s*(?:\d+:)?(\d+)$/);
  if (!m) return undefined;
  const count = Number(m[2]) - Number(m[1]) + 1;
  return count > 0 ? count : undefined;
}

/** 条件に合う論文だけを、候補の行にする */
export function candidateOf(
  work: CrossrefWork,
): Omit<db.AcmPaperRow, "fetched_at"> | undefined {
  const doi = work.DOI?.toLowerCase();
  const title = work.title?.[0]?.replace(/\s+/g, " ").trim();
  const venue = work["container-title"]?.[0]?.replace(/\s+/g, " ").trim();
  const pages = pageCount(work.page);
  if (!doi?.startsWith(`${PREFIX}/`) || !title || !venue) return undefined;
  if (!pages || pages < MIN_PAGES) return undefined;
  const accepted =
    work.type === "proceedings-article" ||
    (work.type === "journal-article" &&
      JOURNALS.some((j) => venue.startsWith(j)));
  if (!accepted) return undefined;
  return {
    doi,
    title,
    venue,
    year: work.issued?.["date-parts"]?.[0]?.[0] ?? null,
    pages,
  };
}

async function sample(type: string): Promise<CrossrefWork[]> {
  const url = `https://api.crossref.org/prefixes/${PREFIX}/works?sample=${SAMPLE}&filter=type:${type}&select=DOI,type,title,container-title,page,issued`;
  const res = await fetch(url, {
    headers: { "User-Agent": "revi (lab-internal paper randomizer)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Crossref が HTTP ${res.status} を返しました`);
  const body = (await res.json()) as { message?: { items?: CrossrefWork[] } };
  return body.message?.items ?? [];
}

/** 会議録と論文誌から無作為に取り、候補に加える。加えた件数を返す */
export async function collectAcmPapers() {
  // 片方が一時的に失敗しても、取れたほうは加える。両方失敗したときだけ失敗にする
  const results = await Promise.allSettled(
    ["proceedings-article", "journal-article"].map(sample),
  );
  const failed = results.flatMap((r) => (r.status === "rejected" ? r : []));
  if (failed.length === results.length) throw failed[0].reason;
  const works = results.flatMap((r) =>
    r.status === "fulfilled" ? r.value : [],
  );
  const candidates = works.flatMap((w) => candidateOf(w) ?? []);
  return db.addAcmPapers(candidates);
}
