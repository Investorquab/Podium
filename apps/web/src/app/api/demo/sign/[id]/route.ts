import { after } from "next/server";
import { demoSign, warmDemoRun } from "@/lib/demo";
import { clientKey, fail, json, limited } from "@/lib/http";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (limited(`demosign:${clientKey(req)}`, 6, 60_000))
    return json({ error: "Too many attempts; wait a minute" }, 429);
  try {
    const r = await demoSign(id);
    if (r.funded)
      after(() =>
        warmDemoRun().catch((e) => console.error("could not prepare the next demo run", e)),
      );
    return json(r);
  } catch (e) {
    return fail(e);
  }
}
