/** Testnet: a low account is topped up by merging a fresh friendbot account into it. */
import { friendbot, horizon } from "@podium/core";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { net, refillXlm } from "../src/lib/stellar";

const xlm = async (a: string) =>
  Number(
    (await horizon(net).loadAccount(a)).balances.find((b) => b.asset_type === "native")?.balance,
  );

describe("XLM refill", () => {
  it("merges a fresh account in when below the minimum, and does nothing above it", async () => {
    const a = Keypair.random().publicKey();
    await friendbot(a);
    const start = await xlm(a);
    await refillXlm(a, start - 1);
    expect(await xlm(a)).toBe(start);
    await refillXlm(a, start + 1);
    expect(await xlm(a)).toBeGreaterThan(start * 1.9);
  });
});
