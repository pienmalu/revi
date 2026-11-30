"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * 読み進めたあとのヘッダー。題名が画面の外に出たら、黒い帯に題名とコメントのボタンを出す。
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
    return () => observer.disconnect();
  }, []);

  return (
    <div className="reading-bar" data-reading={reading} inert={!reading}>
      <p className="reading-bar__title">{title}</p>
      {children}
    </div>
  );
}
