import { clientKey, fail, json, limited } from "@/lib/http";
import { getRun, payReadyLines, refreshRun, resumeFunding, resumeLines } from "@/lib/podium";

/** Ask Gaian for the status of payouts in progress (webhooks may be late or absent). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (limited(`refresh:${clientKey(req)}:${id}`, 20, 60_000))
    return json({ ok: true, skipped: true });
  try {
    const run = await getRun(id);
    if (!run) return json({ error: "Run not found" }, 404);
    if (run.status === "funding") await resumeFunding(id);
    if ((await getRun(id))?.status === "funded") {
      await resumeLines(id);
      await refreshRun(id);
      await payReadyLines(id);
    }
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
