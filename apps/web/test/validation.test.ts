import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { beforeAll, describe, expect, it } from "vitest";

let P: typeof import("../src/lib/podium");
beforeAll(async () => {
  Object.assign(process.env, {
    PGLITE_DIR: "memory://",
    KEY_ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
  });
  P = await import("../src/lib/podium");
});

const k = () => Keypair.random().publicKey();

describe("input validation before anything touches the chain", () => {
  it("refuses a treasury rule where one signer moves money alone", async () => {
    await expect(
      P.createOrg({
        name: "Solo",
        treasury: k(),
        threshold: 1,
        signers: [
          { publicKey: k(), weight: 1, role: "CEO" },
          { publicKey: k(), weight: 1, role: "Admin" },
        ],
      }),
    ).rejects.toThrow(/alone/);
  });

  it("refuses malformed organisations", async () => {
    await expect(
      P.createOrg({ name: "x", treasury: "G", threshold: 2, signers: [] }),
    ).rejects.toThrow();
  });

  it("refuses runs with bad amounts, too many lines or an unknown organisation", async () => {
    await expect(
      P.createRun("org_x", { title: "Prize", lines: [{ name: "A", amount: "0.5" }] }),
    ).rejects.toThrow(/1 USDC/);
    await expect(
      P.createRun("org_x", { title: "Prize", lines: [{ name: "A", amount: "-1" }] }),
    ).rejects.toThrow();
    await expect(
      P.createRun("org_x", {
        title: "Prize",
        lines: Array.from({ length: 51 }, () => ({ name: "A", amount: "1" })),
      }),
    ).rejects.toThrow();
    await expect(
      P.createRun("org_x", { title: "Prize", lines: [{ name: "A", amount: "10" }] }),
    ).rejects.toThrow(/not found/);
  });

  it("does not find claims for unknown tokens", async () => {
    expect(await P.getClaim("nope")).toBeNull();
    await expect(P.claimToWallet("nope", k())).rejects.toThrow(/not found/);
  });
});

describe("validation messages read like sentences", () => {
  it("names the line and field instead of the data path", async () => {
    const { issueText } = await import("../src/lib/issues");
    expect(issueText({ path: ["lines", 0, "amount"], message: "Amounts start at 1 USDC" })).toBe(
      "Line 1, Amount: Amounts start at 1 USDC.",
    );
    expect(issueText({ path: [], message: "Invalid input" })).toBe("Invalid input.");
  });
});
