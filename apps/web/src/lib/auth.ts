import "server-only";
import { cookies } from "next/headers";
import { env } from "./env";
import { isOrgAdmin } from "./podium";

export const adminCookie = (orgId: string) => `podium_admin_${orgId}`;

export async function isAdmin(orgId: string): Promise<boolean> {
  const jar = await cookies();
  return isOrgAdmin(orgId, jar.get(adminCookie(orgId))?.value);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env().PUBLIC_URL.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  };
}
