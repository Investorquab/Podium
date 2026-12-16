import { demoSign } from "@/lib/demo";
import { clientKey, fail, json, limited } from "@/lib/http";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (limited(`demosign:${clientKey(req)}`, 6, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    return json(await demoSign(id));
  } catch (e) {
    return fail(e);
  }
}
