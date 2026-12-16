import { NextResponse } from "next/server";
import { adminCookie, cookieOptions } from "@/lib/auth";
import { isOrgAdmin } from "@/lib/podium";

/** Exchange the admin link for a cookie, then drop the token from the URL. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const target = new URL(`/o/${id}`, req.url);
  if (!(await isOrgAdmin(id, k))) return NextResponse.redirect(new URL("/?admin=invalid", req.url));
  const res = NextResponse.redirect(target, 303);
  res.cookies.set(adminCookie(id), k, cookieOptions());
  return res;
}
