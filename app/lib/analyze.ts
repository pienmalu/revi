import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  getDocument,
  GlobalWorkerOptions,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api";

// 文字の対応表と標準フォントの場所。Next.js は server のコードをまとめ直すので、置き場所は作業場所から数える
const pdfjsDir = path.join(process.cwd(), "node_modules", "pdfjs-dist");
// サーバーコードをまとめた後も、解析用workerを実ファイルから読み込めるようにする。
GlobalWorkerOptions.workerSrc = pathToFileURL(
  path.join(pdfjsDir, "legacy", "build", "pdf.worker.mjs"),
).href;

export type PdfAnalysis = {
  /** 1ページ目でいちばん大きな文字の行 */
  title?: string;
  /** 見出しから切り出したアブストラクト。見出しが無ければ空 */
  abstract: string;
  /** 本文の指紋。文字がほとんど無い（画像だけの）PDFでは null */
  fingerprint: Uint32Array | null;
};

export class PdfReadError extends Error {}

const MAX_PAGES = 60;
const ABSTRACT_PAGES = 2; // アブストラクトを探すページ数
const SHINGLE = 8; // 何文字ずつ区切って比べるか
const SAMPLE = 16; // 指紋を小さくするため、区切りの 1/16 だけを残す
const MIN_HASHES = 30; // これより少ない指紋は比べても当てにならない

export async function analyzePdf(buffer: Buffer): Promise<PdfAnalysis> {
  let pdf;
  try {
    pdf = await getDocument({
      data: new Uint8Array(buffer),
      cMapUrl: path.join(pdfjsDir, "cmaps") + path.sep,
      cMapPacked: true,
      standardFontDataUrl: path.join(pdfjsDir, "standard_fonts") + path.sep,
      isEvalSupported: false,
    }).promise;
  } catch (err) {
    if ((err as Error).name === "PasswordException")
      throw new PdfReadError("パスワード付きのPDFは登録できません");
    console.error("[pdf] 解析の初期化に失敗しました", err);
    throw new PdfReadError("PDFを読み取れませんでした");
  }
  try {
    let text = "";
    let title: string | undefined;
    const lines: string[] = [];
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES); i++) {
      const page = await pdf.getPage(i);
      const items = (await page.getTextContent()).items.filter(
        (it): it is TextItem => "str" in it,
      );
      if (i === 1) title = largestLine(items);
      if (i <= ABSTRACT_PAGES) lines.push(...linesOf(items));
      text += items.map((it) => it.str).join("");
    }
    return {
      title,
      abstract: abstractOf(lines),
      fingerprint: fingerprintOf(text),
    };
  } finally {
    await pdf.destroy();
  }
}

// 和文と欧文で書体が違うと、同じ題名でも文字の大きさが少し違う（16pt の英字と 15pt の和文など）
const SAME_SIZE = 0.9;

/** いちばん大きな文字が続く最初のまとまりを題名とみなす */
function largestLine(items: TextItem[]): string | undefined {
  const sizeOf = (it: TextItem) =>
    Math.round(Math.hypot(it.transform[2], it.transform[3]));
  const sizes = [
    ...new Set(items.filter((it) => it.str.trim()).map(sizeOf)),
  ].sort((a, b) => b - a);
  for (const size of sizes.slice(0, 3)) {
    const run: TextItem[] = [];
    for (const it of items) {
      // 語の間の空白は大きさを持たないことがあるので、文字のあるものだけで区切りを決める
      if (!it.str.trim() || sizeOf(it) >= size * SAME_SIZE) run.push(it);
      else if (run.some((r) => r.str.trim())) break;
      else run.length = 0;
    }
    const joined = joinLines(linesOf(run));
    // ページ番号や飾りの大きな1文字は題名にしない
    if (joined.length >= 6) return joined.slice(0, 300);
  }
  return undefined;
}

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/;

/**
 * 文字のかたまりを、PDF に書かれた順のまま行にまとめる。
 * 高さで並べ直すと2段組の左右の段が混ざるので、順番は変えない（組版ソフトは段ごとに書き出す）。
 */
function linesOf(items: TextItem[]): string[] {
  const lines: string[] = [];
  let line = "";
  let last: { y: number; end: number; size: number } | undefined;
  for (const it of items) {
    if (!it.str) continue;
    const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
    const [x, y] = [it.transform[4], it.transform[5]];
    // 上付きの番号などは少し高さがずれるだけなので、同じ行に入れる
    if (last && Math.abs(y - last.y) > Math.max(size, last.size) * 0.6) {
      lines.push(line);
      line = "";
      last = undefined;
    }
    if (
      last &&
      x - last.end > size * 0.2 &&
      !/\s$/.test(line) &&
      !/^\s/.test(it.str) &&
      !(CJK.test(line.slice(-1)) && CJK.test(it.str[0]))
    )
      line += " ";
    line += it.str;
    if (it.str.trim()) last = { y, end: x + it.width, size };
  }
  lines.push(line);
  return lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** 行をつなぐ。和文は空白を入れず、行末のハイフンで分けた単語は元に戻す */
function joinLines(lines: string[]): string {
  let out = "";
  for (const l of lines) {
    if (!l) continue;
    if (!out) out = l;
    else if (/[a-z]-$/.test(out) && /^[a-z]/.test(l))
      out = out.slice(0, -1) + l;
    else if (CJK.test(out.slice(-1)) || CJK.test(l[0])) out += l;
    else out += ` ${l}`;
  }
  return out;
}

// 見出しは「A B S T R A C T」「概　要」のように字間が空くことがある
const spaced = (word: string) => [...word].join("\\s*");
const ABSTRACT_HEAD = new RegExp(
  `^(?:${["abstract", "概要", "要旨", "あらまし"].map(spaced).join("|")})(?![a-z])\\s*[:：.．—–-]*\\s*`,
  "i",
);
// アブストラクトの次に来る見出し（字間を詰めてから比べる）
const NEXT_HEAD =
  /^(additionalkeywords|keywords?|キーワード|indexterms|ccsconcepts|acmreferenceformat|categoriesandsubjectdescriptors|generalterms|(第?[1i]章?[.．]?)?(introduction|はじめに|まえがき|序論|緒言)|abstract(?![a-z]))/i;
// 見出しの後が長すぎるときは、終わりを見つけ損ねて本文まで読んでいる
const ABSTRACT_MAX = 4000;

/**
 * 「Abstract」「概要」「要旨」「あらまし」で始まる見出しから、次の見出しの直前までを切り出す。
 * 見出しが見つからなければ空を返す（本文の冒頭で補わない）。
 */
export function abstractOf(lines: string[]): string {
  // 全角の英数字などは見出しを探すときだけそろえ、著者の文章そのものは変えない
  const plain = lines.map((l) => l.normalize("NFKC").trim());
  const start = plain.findIndex((l) => ABSTRACT_HEAD.test(l));
  if (start === -1) return "";
  const first = lines[start].trim();
  const body = [
    (ABSTRACT_HEAD.test(first) ? first : plain[start]).replace(
      ABSTRACT_HEAD,
      "",
    ),
  ];
  let ended = false;
  for (let i = start + 1; i < lines.length; i++) {
    if (NEXT_HEAD.test(plain[i].replace(/\s+/g, ""))) {
      ended = true;
      break;
    }
    body.push(lines[i].trim());
  }
  const out = joinLines(body);
  return ended && out.length <= ABSTRACT_MAX ? out : "";
}

export function fingerprintOf(text: string): Uint32Array | null {
  const s = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
  const hashes = new Set<number>();
  for (let i = 0; i + SHINGLE <= s.length; i++) {
    const h = fnv1a(s, i, i + SHINGLE);
    if (h % SAMPLE === 0) hashes.add(h);
  }
  return hashes.size >= MIN_HASHES
    ? Uint32Array.from([...hashes].sort((a, b) => a - b))
    : null;
}

function fnv1a(s: string, start: number, end: number) {
  let h = 0x811c9dc5;
  for (let i = start; i < end; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * 2つの本文がどれだけ重なるか。
 * jaccard: 全体の重なり（修正版どうしは高い）
 * containment: 小さいほうがどれだけ大きいほうに含まれるか（大幅に加筆した版も拾う）
 */
export function similarity(a: Uint32Array, b: Uint32Array) {
  let i = 0;
  let j = 0;
  let common = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      common++;
      i++;
      j++;
    } else if (a[i] < b[j]) i++;
    else j++;
  }
  return {
    jaccard: common / (a.length + b.length - common),
    containment: common / Math.min(a.length, b.length),
  };
}

export const encodeFingerprint = (f: Uint32Array) =>
  Buffer.from(f.buffer, f.byteOffset, f.byteLength).toString("base64");

export function decodeFingerprint(s: string) {
  const buf = Buffer.from(s, "base64");
  return new Uint32Array(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  );
}
