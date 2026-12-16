import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network.js";
import { buildClaimable, buildCloseRun, buildFundRun, buildOpenRun } from "../src/run.js";
import { account, keys } from "./helpers.js";

const [op, treasury, payout, recipient] = keys(4) as ReturnType<typeof keys>;
const now = () => Math.floor(Date.now() / 1000);

describe("run transactions", () => {
  it("opens a payout account with sponsored reserves and a USDC trustline", () => {
    const tx = buildOpenRun(account(op!), { net: TESTNET, payout: payout!.publicKey() });
    expect(tx.operations.map((o) => o.type)).toEqual([
      "beginSponsoringFutureReserves",
      "createAccount",
      "changeTrust",
      "endSponsoringFutureReserves",
    ]);
    expect(tx.operations[2]?.source).toBe(payout!.publicKey());
  });

  it("funds with exactly one treasury payment, sourced from the payout account, with an expiry", () => {
    const exp = now() + 3600;
    const tx = buildFundRun(account(payout!), {
      net: TESTNET,
      treasury: treasury!.publicKey(),
      total: "1250.5",
      expiresAt: exp,
      memo: "run 7",
    });
    expect(tx.source).toBe(payout!.publicKey());
    expect(tx.operations).toHaveLength(1);
    const p = tx.operations[0] as {
      type: string;
      source?: string;
      destination: string;
      amount: string;
    };
    expect(p).toMatchObject({
      type: "payment",
      source: treasury!.publicKey(),
      destination: payout!.publicKey(),
      amount: "1250.5000000",
    });
    expect(tx.timeBounds?.maxTime).toBe(String(exp));
  });

  it("refuses zero totals, bad totals, past expiries and long memos", () => {
    const base = { net: TESTNET, treasury: treasury!.publicKey(), expiresAt: now() + 60 };
    expect(() => buildFundRun(account(payout!), { ...base, total: "0" })).toThrow();
    expect(() => buildFundRun(account(payout!), { ...base, total: "-5" })).toThrow();
    expect(() =>
      buildFundRun(account(payout!), { ...base, total: "5", expiresAt: now() - 1 }),
    ).toThrow();
    expect(() =>
      buildFundRun(account(payout!), { ...base, total: "5", memo: "x".repeat(29) }),
    ).toThrow();
  });

  it("creates a claimable balance the treasury can take back only after the deadline", () => {
    const tx = buildClaimable(account(payout!), {
      net: TESTNET,
      operator: op!.publicKey(),
      treasury: treasury!.publicKey(),
      recipient: recipient!.publicKey(),
      amount: "200",
      deadline: now() + 86400,
    });
    expect(tx.operations.map((o) => o.type)).toEqual([
      "beginSponsoringFutureReserves",
      "createClaimableBalance",
      "endSponsoringFutureReserves",
    ]);
    const cb = tx.operations[1] as { claimants: { destination: string }[] };
    expect(cb.claimants.map((c) => c.destination)).toEqual([
      recipient!.publicKey(),
      treasury!.publicKey(),
    ]);
  });

  it("closes: leftover to treasury, trustline removed, merged into the operator", () => {
    const tx = buildCloseRun(account(payout!), {
      net: TESTNET,
      treasury: treasury!.publicKey(),
      operator: op!.publicKey(),
      usdcLeft: "3.25",
    });
    expect(tx.operations.map((o) => o.type)).toEqual(["payment", "changeTrust", "accountMerge"]);
    const empty = buildCloseRun(account(payout!), {
      net: TESTNET,
      treasury: treasury!.publicKey(),
      operator: op!.publicKey(),
      usdcLeft: "0",
    });
    expect(empty.operations.map((o) => o.type)).toEqual(["changeTrust", "accountMerge"]);
  });
});
