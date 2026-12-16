import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network.js";
import { buildTreasurySetup, checkRule } from "../src/treasury.js";
import { account, keys } from "./helpers.js";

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
