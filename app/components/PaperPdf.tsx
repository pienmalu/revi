"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

type Pdfjs = typeof import("pdfjs-dist");

const LETTER = 792 / 612; // 読み込む前の仮の縦横比
const MAX_PIXELS = 12_000_000; // 1枚の canvas の上限（iOS は大きな canvas を描けない）

/**
 * 最新の版の PDF を、全ページそのまま縦に並べる。
 * 画面に近いページだけを描き、遠ざかったページは消してメモリを空ける。
 */
export function PaperPdf({ src }: { src: string }) {
  const [pdf, setPdf] = useState<{ lib: Pdfjs; doc: PDFDocumentProxy }>();
  const [ratio, setRatio] = useState(LETTER);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | undefined;
    (async () => {
      const lib = await import("pdfjs-dist");
      lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      doc = await lib.getDocument({
        url: src,
        // 日本語フォントの描画に必要（無いと和文だけが消える）
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
      }).promise;
      const first = (await doc.getPage(1)).getViewport({ scale: 1 });
      if (cancelled) return;
      setRatio(first.height / first.width);
      setPdf({ lib, doc });
    })().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [src]);

  if (failed)
    return (
      <section className="pages">
        <p className="pages__error">PDF を開けませんでした</p>
      </section>
    );

  return (
    <section className="pages" aria-label="Full text">
      {pdf ? (
        Array.from({ length: pdf.doc.numPages }, (_, i) => (
          <Sheet
            key={i}
            {...pdf}
            number={i + 1}
            ratio={ratio}
            onCurrent={setCurrent}
          />
        ))
      ) : (
        <div className="sheet" style={{ aspectRatio: `1 / ${ratio}` }} />
      )}
      {pdf && (
        <div className="pages__rail">
          <p className="pages__position" data-visible={current > 0}>
            <b>{current || 1}</b>
            <span>{pdf.doc.numPages}</span>
          </p>
        </div>
      )}
    </section>
  );
}

function Sheet({
  lib,
  doc,
  number,
  ratio,
  onCurrent,
}: {
  lib: Pdfjs;
  doc: PDFDocumentProxy;
  number: number;
  ratio: number;
  onCurrent(page: number): void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textLayer = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);
  const [own, setOwn] = useState(ratio);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = sheet.current!;
    // 画面の前後 1.5 画面ぶんに入ったら描く
    const nearby = new IntersectionObserver(
      ([entry]) => setNear(entry.isIntersecting),
      { rootMargin: "150% 0px" },
    );
    // 画面の中央の線にかかっているページを「いま読んでいるページ」とする
    const center = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && onCurrent(number),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    // 幅が変わったら描き直す。変わっている途中は待つ
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resize = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      const wait = timer === undefined ? 0 : 150;
      clearTimeout(timer);
      timer = setTimeout(() => setWidth(next), wait);
    });
    nearby.observe(el);
    center.observe(el);
    resize.observe(el);
    return () => {
      clearTimeout(timer);
      nearby.disconnect();
      center.disconnect();
      resize.disconnect();
    };
  }, [number, onCurrent]);

  useEffect(() => {
    if (!near || !width) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    let layer: InstanceType<Pdfjs["TextLayer"]> | undefined;
    const target = canvas.current!;
    const text = textLayer.current!;
    (async () => {
      const page = await doc.getPage(number);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setOwn(base.height / base.width);
      const scale = width / base.width;
      const density = Math.min(
        window.devicePixelRatio || 1,
        Math.sqrt(MAX_PIXELS / (width * width * (base.height / base.width))),
      );
      const viewport = page.getViewport({ scale: scale * density });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      task = page.render({
        canvasContext: target.getContext("2d")!,
        viewport,
      });
      await task.promise;
      if (cancelled) return;
      setDrawn(true);
      // 文字を選んでコピーできるよう、透明な文字を重ねる
      text.replaceChildren();
      text.style.setProperty("--scale-factor", String(scale));
      layer = new lib.TextLayer({
        textContentSource: page.streamTextContent(),
        container: text,
        viewport: page.getViewport({ scale }),
      });
      await layer.render();
    })().catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
      target.width = target.height = 0;
      text.replaceChildren();
      setDrawn(false);
    };
  }, [lib, doc, number, near, width]);

  return (
    <div
      ref={sheet}
      className="sheet"
      data-drawn={drawn}
      style={{ aspectRatio: `1 / ${own}` }}
    >
      <canvas ref={canvas} />
      <div ref={textLayer} className="textLayer" />
    </div>
  );
}
