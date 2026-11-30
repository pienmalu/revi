// PDF.js の worker と、日本語などを描くための文字の対応表（cmaps）と標準フォントを public/pdfjs に写す。
// ブラウザはここから読み込む（node_modules は配信されないため）。pnpm install と dev / build の前に動く。
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve("pdfjs-dist/package.json"));
const out = path.join(process.cwd(), "public", "pdfjs");
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(
  path.join(root, "build", "pdf.worker.min.mjs"),
  path.join(out, "pdf.worker.min.mjs"),
);
for (const dir of ["cmaps", "standard_fonts"]) {
  fs.cpSync(path.join(root, dir), path.join(out, dir), { recursive: true });
}
