import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { env } from "./env";
import { issueText } from "./issues";
import { UserError } from "./podium";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Redirect within the site. The Location is a path, not a full URL: behind a
 * proxy `req.url` holds the server's own address (localhost), not the site's.
 */
export function redirectTo(path: `/${string}`) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

/** Turn known errors into clear answers; never leak internals. */
export function fail(e: unknown) {
  if (e instanceof UserError) return json({ error: e.message }, e.status);
  if (e instanceof ZodError) return json({ error: e.issues.map(issueText).join(" ") }, 400);
  if (e instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
  console.error(e);
  return json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
}

/** Browser POSTs that act for an admin must come from our own pages. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const o = new URL(origin);
    const pub = new URL(env().PUBLIC_URL);
    const host = req.headers.get("host");
    return o.host === pub.host || (host !== null && o.host === host);
  } catch {
    return false;
  }
}

/**
 * Small in-memory limiter: enough to stop a burst from one client on one
 * instance. When the table is full it drops expired and quiet keys first and
 * never a key that is over its limit, so flooding it with new keys does not
 * reset anyone's count.
 */
const MAX_KEYS = 5000;
const hits = new Map<string, { times: number[]; max: number; windowMs: number }>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const times = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  times.push(now);
  hits.delete(key);
  hits.set(key, { times, max, windowMs });
  if (hits.size > MAX_KEYS) prune(now);
  return times.length > max;
}

function prune(now: number) {
  for (const [k, e] of hits) {
    if (hits.size <= MAX_KEYS * 0.9) return;
    const live = e.times.filter((t) => now - t < e.windowMs).length;
    if (live <= e.max) hits.delete(k);
  }
}

/**
 * Who is asking. X-Forwarded-For is a list the client can start itself; only
 * the entries added by our own proxy can be trusted, and that proxy appends
 * the address it saw last. On Vercel its own headers, which a client cannot
 * override, come first; elsewhere they could be forged and are ignored.
 */
export function clientKey(req: Request): string {
  if (process.env.VERCEL) {
    const own = req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-real-ip");
    if (own?.trim()) return own.split(",")[0]?.trim() as string;
  }
  const xff = req.headers.get("x-forwarded-for");
  return xff?.split(",").at(-1)?.trim() || "local";
}
