import { after } from "next/server";
import { clientKey, fail, json, limited } from "@/lib/http";
import { addApproval, payReadyLines } from "@/lib/podium";

/**
 * Receives an approver's signed envelope: JSON `{ xdr }` from Freighter, or
 * the `xdr=` form field a SEP-7 wallet posts to its callback. The signature
 * itself is the authorisation, so no session is needed; only valid
 * signatures from the treasury's signers on this run's transaction count.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (limited(`sign:${clientKey(req)}`, 30, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    const type = req.headers.get("content-type") ?? "";
    let xdr: string | null = null;
    if (type.includes("application/json")) xdr = (await req.json())?.xdr ?? null;
    else xdr = String((await req.formData()).get("xdr") ?? "") || null;
    if (!xdr || typeof xdr !== "string" || xdr.length > 20_000)
      return json({ error: "Missing signed transaction" }, 400);
    const r = await addApproval(id, xdr);
    if (r.funded) after(() => payReadyLines(id).then(() => undefined));
    return json(r);
  } catch (e) {
    return fail(e);
  }
}
