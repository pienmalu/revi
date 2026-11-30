import type { ReactNode } from "react";

/**
 * ランダム遷移 URL へのリンク。開くたびに行き先が変わるリダイレクトなので、
 * 先読みや画面内の遷移をしない素の a にする。
 */
export function RandomLink(props: {
  className?: string;
  "aria-label"?: string;
  children: ReactNode;
}) {
  // eslint-disable-next-line @next/next/no-html-link-for-pages -- ページではなくリダイレクト
  return <a href="/" {...props} />;
}
