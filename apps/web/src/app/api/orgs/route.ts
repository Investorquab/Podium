import { clientKey, fail, json, limited } from "@/lib/http";
import { createOrg } from "@/lib/podium";

export async function POST(req: Request) {
  if (limited(`org:${clientKey(req)}`, 5, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    return json(await createOrg(await req.json()));
  } catch (e) {
    return fail(e);
  }
}
