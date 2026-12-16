import { isAdmin } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";
import { closeRun, getRun } from "@/lib/podium";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const run = await getRun(id);
    if (!run) return json({ error: "Run not found" }, 404);
    if (!sameOrigin(req) || !(await isAdmin(run.org_id)))
      return json({ error: "Only the organisation's admin can close a run" }, 403);
    return json(await closeRun(id));
  } catch (e) {
    return fail(e);
  }
}
