import type { NextRequest } from "next/server";
import { KEY_COOKIE, keyMatches } from "@/app/lib/access";
import * as db from "@/app/lib/repo";
import { getFileStream, pdfKey } from "@/app/lib/storage";

/** 版の PDF。研究室用の鍵を覚えたブラウザにだけ返す */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!(await keyMatches(req.cookies.get(KEY_COOKIE)?.value)))
    return new Response(null, { status: 403 });
  const version = await db.getVersion((await ctx.params).id);
  const file = version && (await getFileStream(pdfKey(version.id)));
  if (!file) return new Response(null, { status: 404 });
  return new Response(file, {
    headers: {
      "Content-Type": "application/pdf",
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
