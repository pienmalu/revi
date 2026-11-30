import { NextResponse, type NextRequest } from "next/server";
import { keyMatches, setKeyCookie } from "@/app/lib/access";

/**
 * Slack に返した直リンク（/d/<id>?k=鍵）の入口（next.config.ts の rewrites から来る）。
 * 鍵をクッキーに覚えさせ、鍵を外したアドレスへ送る（そのままコピーして人に送らないように）。
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const key = req.nextUrl.searchParams.get("k");
  const res = NextResponse.redirect(
    new URL(`/d/${encodeURIComponent(id)}`, req.nextUrl.origin),
    302,
  );
  res.headers.set("Cache-Control", "no-store");
  if (await keyMatches(key)) setKeyCookie(res, key!);
  return res;
}
