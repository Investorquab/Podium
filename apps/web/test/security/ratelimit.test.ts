/**
 * F-3: the rate limiter keyed clients by the first X-Forwarded-For entry,
 * which the client writes itself, and cleared every counter once 5000 keys
 * were seen. Both let one client skip the limits.
 */
import { describe, expect, it } from "vitest";
import { clientKey, limited } from "../../src/lib/http";

const req = (xff: string) => new Request("http://x/", { headers: { "x-forwarded-for": xff } });

describe("rate limiting", () => {
  it("does not let a client pick its own key with a forged X-Forwarded-For entry", () => {
    // The proxy appends the real address last; anything before it is client-written.
    expect(clientKey(req("1.1.1.1, 203.0.113.9"))).toBe(clientKey(req("2.2.2.2, 203.0.113.9")));
  });

  it("ignores proxy headers that only a trusted proxy may set, when not behind one", () => {
    const forged = new Request("http://x/", {
      headers: { "x-real-ip": "9.9.9.9", "x-vercel-forwarded-for": "8.8.8.8" },
    });
    expect(clientKey(forged)).toBe("local");
  });

  it("keeps limiting a client after many other keys are seen", () => {
    for (let i = 0; i < 4; i++) limited("victim-key", 3, 60_000);
    expect(limited("victim-key", 3, 60_000)).toBe(true);
    for (let i = 0; i < 6000; i++) limited(`noise-${i}`, 3, 60_000);
    expect(limited("victim-key", 3, 60_000)).toBe(true);
  });
});
