import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 開発用DBはnode_modulesから読む。PDF.jsはworkerも含めてビルドする。
  serverExternalPackages: ["@electric-sql/pglite"],
  // 手元では 127.0.0.1 でも開けるようにする（鍵を覚えていないブラウザの表示を試すため）
  allowedDevOrigins: ["127.0.0.1"],
  // 鍵を持たないブラウザには 403 のページ（app/forbidden.tsx）を返す
  experimental: { authInterrupts: true },
  // PDF の読み取り（analyze.ts）が使う文字の対応表と標準フォントを、Vercel に一緒に置く
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./node_modules/pdfjs-dist/cmaps/**",
      "./node_modules/pdfjs-dist/standard_fonts/**",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./db/migrations/**",
    ],
  },
  // 利用者データは実行環境で保持し、アプリの配布物には同梱しない。
  outputFileTracingExcludes: {
    "*": ["./data/**/*"],
  },
  async rewrites() {
    return {
      // Slack に返した直リンク（/d/<id>?k=鍵）は、鍵をクッキーに移す入口を先に通す
      beforeFiles: [
        {
          source: "/d/:id",
          has: [{ type: "query", key: "k" }],
          destination: "/api/enter/:id",
        },
      ],
    };
  },
  async headers() {
    return [
      {
        // 検索エンジンに載せない。リンク先に鍵入りの URL を漏らさない
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
