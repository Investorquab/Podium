import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

let S: typeof import("../src/lib/secrets");
beforeAll(async () => {
  process.env.KEY_ENCRYPTION_SECRET = randomBytes(32).toString("hex");
  S = await import("../src/lib/secrets");
});

describe("secrets", () => {
  it("encrypts payout keys so the database alone does not reveal them", () => {
    const sealed = S.encrypt("SBSECRET");
    expect(sealed).not.toContain("SBSECRET");
    expect(S.decrypt(sealed)).toBe("SBSECRET");
    expect(S.encrypt("SBSECRET")).not.toBe(sealed);
  });

  it("detects tampering", () => {
    const [iv, tag, ct] = S.encrypt("hello").split(".");
    const flipped = Buffer.from(ct as string, "base64url");
    flipped[0] = (flipped[0] as number) ^ 1;
    expect(() => S.decrypt([iv, tag, flipped.toString("base64url")].join("."))).toThrow();
  });

  it("stores only hashes of capability tokens and compares them in constant time", () => {
    const t = S.newToken();
    expect(t.length).toBeGreaterThanOrEqual(32);
    expect(S.sameHash(S.hashToken(t), S.hashToken(t))).toBe(true);
    expect(S.sameHash(S.hashToken(t), S.hashToken(`${t}x`))).toBe(false);
  });
});
