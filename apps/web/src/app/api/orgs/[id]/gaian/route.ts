import { isAdmin } from "@/lib/auth";
import { connectGaianSandbox } from "@/lib/gaian-org";
import { fail, json, sameOrigin } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    if (!sameOrigin(req) || !(await isAdmin(id)))
      return json({ error: "Only the organisation's admin can connect Gaian" }, 403);
    return json(await connectGaianSandbox(id));
  } catch (e) {
    return fail(e);
  }
}
