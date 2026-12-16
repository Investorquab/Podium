import { NextResponse } from "next/server";
import { demoRunForJudge } from "@/lib/demo";
import { clientKey, limited } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  // Opening a run costs testnet transactions: never do it for a link prefetch.
  if (req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch")
    return new NextResponse(null, { status: 204 });
  if (limited(`demo:${clientKey(req)}`, 6, 60_000))
    return new NextResponse("Too many demo runs; wait a minute.", { status: 429 });
  try {
    const id = await demoRunForJudge();
    return NextResponse.redirect(new URL(`/r/${id}`, req.url), 303);
  } catch (e) {
    console.error(e);
    return new NextResponse(
      "The demo could not start a run right now (testnet may be slow). Try again in a minute.",
      {
        status: 503,
      },
    );
  }
}
