import { expect, it, vi } from "vitest";

vi.mock("@/lib/demo", () => ({ demoRunForJudge: async () => "run_1" }));
vi.mock("@/lib/podium", () => ({
  UserError: class extends Error {},
  isOrgAdmin: async (_id: string, k: string) => k === "good",
}));

import { GET as demo } from "@/app/demo/route";
import { GET as enter } from "@/app/o/[id]/enter/route";

// Behind a proxy, Next gives routes the address the server listens on.
const inner = "https://localhost:3000";
const params = Promise.resolve({ id: "org_1" });

it("sends judges to the run on the site they opened, not to localhost", async () => {
  const res = await demo(new Request(`${inner}/demo`));
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/r/run_1");
});

it("keeps an organiser's admin link on the same site and sets the cookie", async () => {
  const res = await enter(new Request(`${inner}/o/org_1/enter?k=good`), { params });
  expect(res.headers.get("location")).toBe("/o/org_1");
  expect(res.headers.get("set-cookie")).toContain("good");
});

it("sends a wrong admin link to the home page without a cookie", async () => {
  const res = await enter(new Request(`${inner}/o/org_1/enter?k=bad`), { params });
  expect(res.headers.get("location")).toBe("/?admin=invalid");
  expect(res.headers.get("set-cookie")).toBeNull();
});
