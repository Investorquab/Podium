import { isAdmin } from "@/lib/auth";
import { fail, json, sameOrigin } from "@/lib/http";
import { createRun } from "@/lib/podium";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    if (!sameOrigin(req) || !(await isAdmin(id)))
      return json({ error: "Only the organisation's admin can create runs" }, 403);
    return json(await createRun(id, await req.json()));
  } catch (e) {
    return fail(e);
  }
}
