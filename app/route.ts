import { NextResponse, type NextRequest } from "next/server";
import { KEY_COOKIE, keyMatches, setKeyCookie } from "./lib/access";
import { destination } from "./lib/lottery";

/**
 * ランダム遷移 URL。開くたびに、外の論文か研究室内の原稿のどれかへ飛ばす。
 * 研究室用の鍵（?k= かクッキー）が無ければ、外の論文だけにする。
 */
export async function GET(req: NextRequest) {
  const given = req.nextUrl.searchParams.get("k");
  const fromLink = await keyMatches(given);
  const hasKey =
    fromLink || (await keyMatches(req.cookies.get(KEY_COOKIE)?.value));
  // 行き先には鍵を付けない。鍵はクッキーに覚えさせる
  const res = NextResponse.redirect(
    new URL(await destination(hasKey), req.nextUrl.origin),
    302,
  );
  res.headers.set("Cache-Control", "no-store");
  if (fromLink) setKeyCookie(res, given!);
  return res;
}
