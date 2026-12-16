import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, json, sameOrigin } from "@/lib/http";
import { retryLine } from "@/lib/podium";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const [row] = await (await db()).query<{ org_id: string }>(
      "select r.org_id from lines l join runs r on r.id=l.run_id where l.id=$1",
      [id],
    );
    if (!row) return json({ error: "Not found" }, 404);
    if (!sameOrigin(req) || !(await isAdmin(row.org_id)))
      return json({ error: "Only the organisation's admin can retry" }, 403);
    return json(await retryLine(id));
  } catch (e) {
    return fail(e);
  }
}
