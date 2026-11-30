// テスト用の PDF を作る

/**
 * 簡単な PDF（Helvetica の英文、1ページ 45 行。1行目は大きな文字の題名）。
 * titleSizes を渡すと、1行目を空白で区切った語ごとに、その大きさで同じ行へ続けて書く
 */
export function makePdf(
  lines: string[],
  landscape = false,
  titleSizes?: number[],
) {
  const [w, h] = landscape ? [842, 595] : [595, 842];
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += 45) pages.push(lines.slice(i, i + 45));
  if (!pages.length) pages.push([]);
  const objs: string[] = [];
  const add = (o: string) => (objs.push(o), objs.length);
  const catalog = add("");
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  const esc = (t: string) => t.replace(/[\\()]/g, (c) => "\\" + c);
  for (const [pi, pg] of pages.entries()) {
    const words = titleSizes ? pg[0].split(" ") : [pg[0]];
    const title =
      pi === 0 && pg.length
        ? `BT 50 ${h - 60} Td ` +
          words
            .map(
              (w, i) =>
                `/F1 ${titleSizes?.[i] ?? 20} Tf (${esc(i ? ` ${w}` : w)}) Tj`,
            )
            .join(" ") +
          " ET\n"
        : "";
    const body = pg
      .slice(pi === 0 ? 1 : 0)
      .map((l, i) => `BT /F1 9 Tf 50 ${h - 90 - i * 16} Td (${esc(l)}) Tj ET`)
      .join("\n");
    const content = title + body;
    const c = add(
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    );
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`,
      ),
    );
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] =
    `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out +=
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const letters = "abcdefghijklmnopqrstuvwxyz";
const vocab = Array.from({ length: 5000 }, () =>
  Array.from(
    { length: 3 + Math.floor(Math.random() * 7) },
    () => letters[Math.floor(Math.random() * 26)],
  ).join(""),
);
// 同じ研究室の論文は分野の言葉が共通なので、よく出る言葉を混ぜる
const common =
  "model data review comment version paper figure table result method".split(
    " ",
  );
const word = () =>
  Math.random() < 0.3
    ? common[Math.floor(Math.random() * common.length)]
    : vocab[Math.floor(Math.random() * vocab.length)];
export const sentence = () => Array.from({ length: 12 }, word).join(" ") + ".";
export const paper = (n: number) => Array.from({ length: n }, sentence);
export const revise = (lines: string[], ratio: number) =>
  lines.map((l) => (Math.random() < ratio ? sentence() : l));
