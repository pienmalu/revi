import type { Metadata, Viewport } from "next";
import "@fontsource-variable/open-sans";
import "./styles/site.css";
import { SITE_NAME } from "./lib/site";

export const metadata: Metadata = {
  title: SITE_NAME,
  // 研究室の中だけで使う。検索エンジンに載せず、外のリンクへ鍵入りの URL を渡さない
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
