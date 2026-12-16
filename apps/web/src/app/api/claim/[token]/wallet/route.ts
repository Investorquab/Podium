import { clientKey, fail, json, limited } from "@/lib/http";
import { claimToWallet } from "@/lib/podium";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (limited(`claim:${clientKey(req)}`, 20, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    const { address } = await req.json();
    if (typeof address !== "string") return json({ error: "Missing address" }, 400);
    await claimToWallet(token, address);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
