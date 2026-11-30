"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * 読み進めたあとのヘッダー。題名が画面の外に出たら、黒い帯に題名とコメントのボタンを出す。
 * 帯の下の線は、ページ全体のどこまで読んだかを表す。
 */
export function ReadingBar({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const [reading, setReading] = useState(false);

  useEffect(() => {
    const heading = document.getElementById("paper-title");
    if (!heading) return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setReading(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(heading);

    let frame = 0;
    const root = document.documentElement;
    const update = () => {
      frame = 0;
      const range = root.scrollHeight - window.innerHeight;
      root.style.setProperty(
        "--read",
        range > 0 ? String(Math.min(1, window.scrollY / range)) : "0",
      );
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="reading-bar" data-reading={reading} inert={!reading}>
      <p className="reading-bar__title">{title}</p>
      {children}
    </div>
  );
}
