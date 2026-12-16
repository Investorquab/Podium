import { createHmac, timingSafeEqual } from "node:crypto";

/** Top-level keys sorted, compact JSON; "" when there is no body. Gaian signs and expects this form. */
export function canonicalBody(payload?: Record<string, unknown> | null): string {
  if (!payload) return "";
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(payload).sort()) {
    if (payload[k] !== undefined) sorted[k] = payload[k];
  }
  return JSON.stringify(sorted);
}

/** base64 with + and / replaced, padding kept (Gaian rejects unpadded signatures). */
export function requestSignature(
  secret: string,
  parts: {
    apiKey: string;
    method: string;
    path: string;
    query: string;
    body: string;
    timestamp: string;
  },
): string {
  const message =
    parts.apiKey +
    parts.method.toUpperCase() +
    parts.path +
    parts.query +
    parts.body +
    parts.timestamp;
  return createHmac("sha256", secret)
    .update(message)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Check a webhook delivery: `X-Gaian-Signature` is `sha256=<hex>` of
 * `{timestamp}.{raw body}`. Deliveries older than `maxAgeSec` are refused
 * to limit replays.
 */
export function verifyWebhook(opts: {
  secret: string;
  timestamp: string | null;
  rawBody: string;
  signature: string | null;
  maxAgeSec?: number;
  now?: number;
}): boolean {
  if (!opts.timestamp || !opts.signature || !/^\d+$/.test(opts.timestamp)) return false;
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(opts.timestamp)) > (opts.maxAgeSec ?? 300)) return false;
  const expected = `sha256=${createHmac("sha256", opts.secret).update(`${opts.timestamp}.${opts.rawBody}`).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(opts.signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
