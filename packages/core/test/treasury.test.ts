import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network";
import { buildTreasurySetup, checkRule, checkTreasuryProof, proveTreasury } from "../src/treasury";
import { account, keys } from "./helpers";

const [t, a, b, c] = keys(4) as [
  ReturnType<typeof keys>[0],
  ReturnType<typeof keys>[0],
  ReturnType<typeof keys>[0],
  ReturnType<typeof keys>[0],
];
const signers = [a, b, c].map((k) => ({ publicKey: k.publicKey(), weight: 1 }));

describe("treasury rule", () => {
  it("accepts 2 of 3", () => {
    expect(checkRule({ signers, threshold: 2 })).toEqual({
      ok: true,
      errors: [],
      singleSignerCanMove: false,
    });
  });

  it("refuses a rule where one person can move money alone", () => {
    const r = checkRule({ signers: [{ ...signers[0]!, weight: 2 }, signers[1]!], threshold: 2 });
    expect(r.ok).toBe(false);
    expect(r.singleSignerCanMove).toBe(true);
  });

  it("refuses unreachable thresholds, duplicates, bad keys and a lone signer", () => {
    expect(checkRule({ signers, threshold: 4 }).ok).toBe(false);
    expect(checkRule({ signers: [signers[0]!, signers[0]!], threshold: 2 }).ok).toBe(false);
    expect(
      checkRule({ signers: [{ publicKey: "GBAD", weight: 1 }, signers[1]!], threshold: 2 }).ok,
    ).toBe(false);
    expect(checkRule({ signers: [signers[0]!], threshold: 1 }).ok).toBe(false);
  });

  it("names the signers in its messages and checks the key checksum", () => {
    const dup = checkRule({
      signers: [
        { ...signers[0]!, role: "CEO" },
        { ...signers[0]!, role: "Admin" },
      ],
      threshold: 2,
    });
    expect(dup.errors).toContain("CEO and Admin have the same key; each signer needs their own");
    // Right shape, wrong checksum.
    const bad = `${signers[1]!.publicKey.slice(0, 55)}${signers[1]!.publicKey.endsWith("A") ? "B" : "A"}`;
    const r = checkRule({
      signers: [signers[0]!, { publicKey: bad, weight: 1, role: "Finance" }],
      threshold: 2,
    });
    expect(r.errors[0]).toMatch(/^Finance: that is not a Stellar public key/);
  });
});

describe("treasury setup transaction", () => {
  it("adds the trustline and signers, then turns the master key off last", () => {
    const tx = buildTreasurySetup(account(t), { rule: { signers, threshold: 2 }, net: TESTNET });
    const types = tx.operations.map((o) => o.type);
    expect(types).toEqual(["changeTrust", "setOptions", "setOptions", "setOptions", "setOptions"]);
    const last = tx.operations.at(-1) as {
      masterWeight?: number;
      medThreshold?: number;
      highThreshold?: number;
    };
    expect(last.masterWeight).toBe(0);
    expect(last.medThreshold).toBe(2);
    expect(last.highThreshold).toBe(2);
  });

  it("buys test USDC only on testnet", () => {
    const tx = buildTreasurySetup(account(t), {
      rule: { signers, threshold: 2 },
      net: TESTNET,
      buyTestUsdc: "50",
    });
    expect(tx.operations[1]?.type).toBe("pathPaymentStrictReceive");
    expect(() =>
      buildTreasurySetup(account(t), {
        rule: { signers, threshold: 2 },
        net: { ...TESTNET, name: "public" },
        buyTestUsdc: "50",
      }),
    ).toThrow();
  });
});

describe("registration proof", () => {
  it("accepts only the treasury key's signature over the exact name", () => {
    const t = Keypair.random();
    const proof = proveTreasury(t, "Acme");
    expect(checkTreasuryProof(t.publicKey(), "Acme", proof)).toBe(true);
    expect(checkTreasuryProof(t.publicKey(), " Acme ", proof)).toBe(true);
    expect(checkTreasuryProof(t.publicKey(), "Acme Ltd", proof)).toBe(false);
    expect(checkTreasuryProof(Keypair.random().publicKey(), "Acme", proof)).toBe(false);
    expect(checkTreasuryProof(t.publicKey(), "Acme", proveTreasury(Keypair.random(), "Acme"))).toBe(
      false,
    );
    expect(checkTreasuryProof(t.publicKey(), "Acme", "not base64!")).toBe(false);
    expect(checkTreasuryProof(t.publicKey(), "Acme", "")).toBe(false);
  });
});
