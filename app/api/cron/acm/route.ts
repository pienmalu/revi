import type { NextRequest } from "next/server";
import { collectAcmPapers } from "@/app/lib/acm";
import { config } from "@/app/lib/config";

export const maxDuration = 60;

/** 1日1回（vercel.json）、外の論文の候補を足す */
export async function GET(req: NextRequest) {
  if (
    !config.cronSecret ||
    req.headers.get("authorization") !== `Bearer ${config.cronSecret}`
  )
    return new Response(null, { status: 401 });
  return Response.json({ added: await collectAcmPapers() });
}
