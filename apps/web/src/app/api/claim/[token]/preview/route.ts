import { clientKey, fail, json, limited } from "@/lib/http";
import { previewQr } from "@/lib/podium";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (limited(`claim:${clientKey(req)}`, 20, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    const { qr } = await req.json();
    if (typeof qr !== "string") return json({ error: "Missing QR" }, 400);
    return json(await previewQr(token, qr));
  } catch (e) {
    return fail(e);
  }
}
