/**
 * Failure paths through the app's service layer on Stellar testnet: bad and
 * wrong-network signatures, expired approvals, an unreadable QR, a QR asking
 * for more than the line's budget, a bank payout Gaian fails, and claims on a
 * closed run. Run with `pnpm --filter @podium/web test:live`.
 */
import { proveTreasury } from "@podium/core";
import { Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type FakeGaian, PIX, VIETQR } from "../../../packages/gaian/test/fake-gaian";
import { makeTreasury, net, sign, startApp } from "./live-setup";

const log = (...a: unknown[]) => console.log("[errors]", ...a);
let fake: FakeGaian;
let P: Awaited<ReturnType<typeof startApp>>["P"];

beforeAll(async () => {
  ({ fake, P } = await startApp());
});
afterAll(() => fake?.close());

describe("Podium failure paths on testnet", () => {
  it("refuses bad approvals, expires runs, and handles failed or over-budget payouts", async () => {
    const t = await makeTreasury("40");
    const org = await P.createOrg({
      name: "Failure paths",
      treasury: t.treasury.publicKey(),
      threshold: 2,
      signers: t.signers,
      proof: proveTreasury(t.treasury, "Failure paths"),
    });
    // Before the organisation connects to Gaian, a bank QR is refused even
    // when called directly: the payout could never be made.
    const early = await P.createRun(org.id, {
      title: "Before Gaian",
      lines: [{ name: "A", amount: "1" }],
    });
    const [earlyLink] = await P.claimLinks(early.id);
    await expect(P.confirmQr(earlyLink!.token, VIETQR)).rejects.toThrow(/not available/);
    await P.setGaianUser(org.id, "usr_fake");

    // --- Approvals ---------------------------------------------------------
    const expiring = await P.createRun(org.id, {
      title: "Will expire",
      lines: [{ name: "A", amount: "1" }],
    });
    const run = await P.createRun(org.id, {
      title: "Failure run",
      lines: [
        { name: "Linh (simulate fail)", amount: "5" },
        { name: "Joana", amount: "1" },
        { name: "Unclaimed", amount: "2" },
      ],
    });
    const r = (await P.getRun(run.id))!;

    // Signed for the public network: the signature does not match this testnet transaction.
    const wrongNet = sign(r.fund_xdr, t.ceo, Networks.PUBLIC);
    await expect(P.addApproval(run.id, wrongNet)).rejects.toThrow(/No valid signature/);

    // A changed transaction (different memo) signed by a real signer is refused.
    const env = TransactionBuilder.fromXDR(r.fund_xdr, net.passphrase);
    const tampered = TransactionBuilder.cloneFrom(env as never, { fee: "200" })
      .clearOperations()
      .addOperation(
        Operation.payment({
          source: t.treasury.publicKey(),
          destination: r.payout_public,
          asset: net.usdc,
          amount: "40",
        }),
      )
      .build();
    tampered.sign(t.ceo);
    await expect(P.addApproval(run.id, tampered.toXDR())).rejects.toThrow();

    // Garbage is refused without a crash.
    await expect(P.addApproval(run.id, "not-xdr")).rejects.toThrow();

    // The same signer twice still counts once.
    expect((await P.addApproval(run.id, sign(r.fund_xdr, t.ceo))).funded).toBe(false);
    expect((await P.addApproval(run.id, sign(r.fund_xdr, t.ceo))).funded).toBe(false);
    expect((await P.signatureWeight(run.id)).weight).toBe(1);
    const signedEvents = (await P.ledger(org.id)).filter((e) => e.kind === "run.signed");
    expect(signedEvents).toHaveLength(1);

    // Expired: once the approval window has passed, signing is refused.
    const { db } = await import("../src/lib/db");
    await (await db()).query(
      "update runs set expires_at = now() - interval '1 minute' where id=$1",
      [expiring.id],
    );
    expect((await P.getRun(expiring.id))?.status).toBe("expired");
    const ex = (await P.getRun(expiring.id))!;
    await expect(P.addApproval(expiring.id, sign(ex.fund_xdr, t.ceo))).rejects.toThrow(/expired/);
    await expect(P.closeRun(expiring.id)).rejects.toThrow(/cannot be closed/);

    // --- Recipients ----------------------------------------------------------
    const [linh, joana, unclaimed] = (await P.claimLinks(run.id)).map((l) => l.token) as [
      string,
      string,
      string,
    ];
    await expect(P.previewQr(linh, "this is not a bank QR")).rejects.toThrow();
    await P.confirmQr(linh, VIETQR);
    // Pix sandbox QR asks for a fixed 25.00 BRL; Joana's line is 1 USDC.
    await expect(P.confirmQr(joana, PIX)).rejects.toThrow(/more than your 1.00 USDC/);

    const funded = await P.addApproval(run.id, sign(r.fund_xdr, t.fin));
    expect(funded.funded).toBe(true);
    const paid = await P.payReadyLines(run.id);
    log("paid", paid);

    // Gaian fails Linh's order: the line needs attention and is not paid twice.
    for (let i = 0; i < 10; i++) {
      await P.refreshRun(run.id);
      const l = (await P.getLines(run.id))[0]!;
      if (l.status !== "processing") break;
      await new Promise((res) => setTimeout(res, 1000));
    }
    const lines = await P.getLines(run.id);
    log(
      "lines",
      lines.map((l) => [l.name, l.status, l.error]),
    );
    expect(lines[0]!.status).toBe("failed");
    expect(lines[0]!.stellar_tx).toBeTruthy();
    await expect(P.retryLine(lines[0]!.id)).rejects.toThrow(/already went to Gaian/);

    // Over budget: refused when confirming, so the line still waits and nothing was sent.
    expect(lines[1]!.status).toBe("waiting");
    expect(lines[1]!.stellar_tx).toBeFalsy();

    // --- Closing -----------------------------------------------------------
    const closed = await P.closeRun(run.id);
    log("closed", closed);
    expect(Number(closed.returned)).toBeGreaterThanOrEqual(3); // Joana 1 + Unclaimed 2
    await expect(P.claimToWallet(unclaimed, t.treasury.publicKey())).rejects.toThrow();
    await expect(P.closeRun(run.id)).rejects.toThrow(/cannot be closed/);
    const kinds = (await P.ledger(org.id)).map((e) => e.kind);
    log("ledger", [...kinds].reverse());
    expect(kinds).toContain("line.failed");
    expect(kinds).toContain("run.closed");
  });
});
