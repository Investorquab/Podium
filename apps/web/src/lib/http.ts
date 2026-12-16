import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { env } from "./env";
import { UserError } from "./podium";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Turn known errors into clear answers; never leak internals. */
export function fail(e: unknown) {
  if (e instanceof UserError) return json({ error: e.message }, e.status);
  if (e instanceof ZodError)
    return json(
      { error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") },
      400,
    );
  if (e instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
  console.error(e);
  return json(
    { error: "Something went wrong on our side. Nothing was paid twice; try again." },
    500,
  );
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

/** Small in-memory limiter: enough to stop a burst from one client on one instance. */
const hits = new Map<string, number[]>();
export function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

export function clientKey(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
