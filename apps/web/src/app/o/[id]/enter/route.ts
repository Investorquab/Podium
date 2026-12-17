import { adminCookie, cookieOptions } from "@/lib/auth";
import { redirectTo } from "@/lib/http";
import { isOrgAdmin } from "@/lib/podium";

/** Exchange the admin link for a cookie, then drop the token from the URL. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = new URL(req.url).searchParams.get("k") ?? "";
  if (!(await isOrgAdmin(id, k))) return redirectTo("/?admin=invalid");
  const res = redirectTo(`/o/${id}`);
  res.cookies.set(adminCookie(id), k, cookieOptions());
  return res;
}
