/**
 * Live run against Stellar testnet. Not part of `pnpm check`; run with
 * `pnpm --filter @podium/core test:live`. Creates throwaway accounts with
 * friendbot and test USDC from the DEX.
 */
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { friendbot, horizon, submit, usdcBalance } from "../src/horizon.js";
import { TESTNET } from "../src/network.js";
import { buildClaimable, buildCloseRun, buildFundRun, buildOpenRun } from "../src/run.js";
import { mergeApprovals } from "../src/signatures.js";
import { buildTreasurySetup } from "../src/treasury.js";

const net = TESTNET;
const P = net.passphrase;
const log = (...a: unknown[]) => console.log("[live]", ...a);
const load = (id: string) => horizon(net).loadAccount(id);
const sign = (xdr: string, kp: Keypair) => {
  const t = TransactionBuilder.fromXDR(xdr, P);
  t.sign(kp);
  return t.toXDR();
};

describe("Podium on testnet", () => {
  it("runs the full approval and payout-account cycle", async () => {
    const [treasury, ceo, admin, fin, operator, payoutA, payoutB, recipient] = Array.from(
      { length: 8 },
      () => Keypair.random(),
    ) as Keypair[];
    await Promise.all([
      friendbot(treasury!.publicKey()),
      friendbot(operator!.publicKey()),
      friendbot(recipient!.publicKey()),
    ]);
    const signers = [ceo!, admin!, fin!].map((k) => ({ publicKey: k.publicKey(), weight: 1 }));
    log("treasury", treasury!.publicKey(), "operator", operator!.publicKey());

    // Treasury: trustline, 50 test USDC, 3 signers, master off, 2 of 3.
    const setup = buildTreasurySetup(await load(treasury!.publicKey()), {
      rule: { signers, threshold: 2 },
      net,
      buyTestUsdc: "50",
    });
    setup.sign(treasury!);
    const s1 = await submit(net, setup);
    log("treasury setup", s1);
    expect(s1.ok).toBe(true);
    expect(await usdcBalance(net, treasury!.publicKey())).toBe("50.0000000");

    // The master key is now useless.
    const open0 = buildOpenRun(await load(operator!.publicKey()), {
      net,
      payout: payoutA!.publicKey(),
    });
    open0.sign(operator!, payoutA!);
    const o1 = await submit(net, open0);
    log("open run A", o1);
    expect(o1.ok).toBe(true);
    const openB = buildOpenRun(await load(operator!.publicKey()), {
      net,
      payout: payoutB!.publicKey(),
    });
    openB.sign(operator!, payoutB!);
    const o2 = await submit(net, openB);
    log("open run B", o2);
    expect(o2.ok).toBe(true);

    const exp = Math.floor(Date.now() / 1000) + 3600;
    const fundA = buildFundRun(await load(payoutA!.publicKey()), {
      net,
      treasury: treasury!.publicKey(),
      total: "12.5",
      expiresAt: exp,
      memo: "run A",
    }).toXDR();
    const fundB = buildFundRun(await load(payoutB!.publicKey()), {
      net,
      treasury: treasury!.publicKey(),
      total: "7",
      expiresAt: exp,
      memo: "run B",
    }).toXDR();

    // Old treasury master key cannot fund.
    const master = TransactionBuilder.fromXDR(fundA, P);
    master.sign(treasury!, payoutA!);
    const m = await submit(net, master as never);
    log("master key only (expect op_bad_auth)", m);
    expect(m.ok).toBe(false);

    // One approver is not enough.
    const one = mergeApprovals(fundA, [sign(fundA, ceo!)], signers, P);
    one.tx.sign(payoutA!);
    const r1 = await submit(net, one.tx);
    log("1 of 3 (expect op_bad_auth)", r1);
    expect(r1.ok).toBe(false);
    expect(!r1.ok && r1.codes.operations?.[0]).toBe("op_bad_auth");

    // Run B is approved and submitted first; run A's approval must still be valid afterwards.
    const b = mergeApprovals(fundB, [sign(fundB, admin!), sign(fundB, fin!)], signers, P);
    b.tx.sign(payoutB!);
    const rb = await submit(net, b.tx);
    log("run B 2 of 3", rb);
    expect(rb.ok).toBe(true);

    // Under-signed attempts are rejected at validation and use no sequence
    // number, so the same approval still goes through once 2 of 3 have signed.
    const a = mergeApprovals(fundA, [sign(fundA, ceo!), sign(fundA, admin!)], signers, P);
    expect(a.check.weight).toBe(2);
    a.tx.sign(payoutA!);
    const ra = await submit(net, a.tx);
    log("run A 2 of 3, after the refused attempts and after run B", ra);
    expect(ra.ok).toBe(true);
    expect(await usdcBalance(net, payoutA!.publicKey())).toBe("12.5000000");
    expect(await usdcBalance(net, treasury!.publicKey())).toBe("30.5000000");

    // Resubmitting the same approval pays nothing twice: the network returns the original.
    const replay = await submit(net, a.tx);
    log("replay (expect same hash, no second payment)", replay);
    expect(replay.ok && ra.ok && replay.hash === ra.hash).toBe(true);
    expect(await usdcBalance(net, treasury!.publicKey())).toBe("30.5000000");

    // Claimable balance for a recipient outside Gaian's markets.
    const cb = buildClaimable(await load(payoutA!.publicKey()), {
      net,
      operator: operator!.publicKey(),
      treasury: treasury!.publicKey(),
      recipient: recipient!.publicKey(),
      amount: "2.5",
      deadline: Math.floor(Date.now() / 1000) + 30 * 86400,
    });
    cb.sign(payoutA!, operator!);
    const rc = await submit(net, cb);
    log("claimable 2.5", rc);
    expect(rc.ok).toBe(true);

    // Close run A while the claimable balance is outstanding: works because the operator sponsors it.
    const left = await usdcBalance(net, payoutA!.publicKey());
    const close = buildCloseRun(await load(payoutA!.publicKey()), {
      net,
      treasury: treasury!.publicKey(),
      operator: operator!.publicKey(),
      usdcLeft: left,
    });
    close.sign(payoutA!);
    const rclose = await submit(net, close);
    log("close run A, leftover", left, rclose);
    expect(rclose.ok).toBe(true);
    expect(await usdcBalance(net, treasury!.publicKey())).toBe("40.5000000");
    await expect(load(payoutA!.publicKey())).rejects.toThrow();
  });

  it("refuses an approval after its expiry", async () => {
    const [treasury, ceo, admin, operator, payout] = Array.from({ length: 5 }, () =>
      Keypair.random(),
    ) as Keypair[];
    await Promise.all([friendbot(treasury!.publicKey()), friendbot(operator!.publicKey())]);
    const signers = [ceo!, admin!].map((k) => ({ publicKey: k.publicKey(), weight: 1 }));
    const setup = buildTreasurySetup(await load(treasury!.publicKey()), {
      rule: { signers, threshold: 2 },
      net,
      buyTestUsdc: "5",
    });
    setup.sign(treasury!);
    expect((await submit(net, setup)).ok).toBe(true);
    const open = buildOpenRun(await load(operator!.publicKey()), {
      net,
      payout: payout!.publicKey(),
    });
    open.sign(operator!, payout!);
    expect((await submit(net, open)).ok).toBe(true);
    const fund = buildFundRun(await load(payout!.publicKey()), {
      net,
      treasury: treasury!.publicKey(),
      total: "1",
      expiresAt: Math.floor(Date.now() / 1000) + 6,
    }).toXDR();
    const m = mergeApprovals(fund, [sign(fund, ceo!), sign(fund, admin!)], signers, P);
    m.tx.sign(payout!);
    await new Promise((r) => setTimeout(r, 12_000));
    const r = await submit(net, m.tx);
    log("expired approval (expect tx_too_late)", r);
    expect(!r.ok && r.codes.transaction).toBe("tx_too_late");
  });
});
