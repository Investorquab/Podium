import { verifyWebhook } from "@podium/gaian";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { json } from "@/lib/http";
import { refreshLine } from "@/lib/podium";

/**
 * Gaian's `order.status.updated` webhook. The body is only a hint: after
 * checking the signature, Podium asks Gaian for the order's status itself.
 */
export async function POST(req: Request) {
  const secret = env().GAIAN_WEBHOOK_SECRET;
  if (!secret) return json({ error: "Webhooks are not configured" }, 404);
  const raw = await req.text();
  const ok = verifyWebhook({
    secret,
    timestamp: req.headers.get("x-gaian-timestamp"),
    rawBody: raw,
    signature: req.headers.get("x-gaian-signature"),
  });
  if (!ok) return json({ error: "Bad signature" }, 401);
  let orderId: string | undefined;
  try {
    orderId = JSON.parse(raw)?.orderId;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (typeof orderId !== "string") return json({ ok: true });
  const [line] = await (await db()).query<{ id: string }>(
    "select id from lines where gaian_order_id=$1",
    [orderId],
  );
  if (line) await refreshLine(line.id);
  return json({ ok: true });
}
