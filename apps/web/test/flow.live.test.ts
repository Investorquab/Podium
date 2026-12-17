/**
 * The whole Podium flow through the app's service layer, on Stellar
 * testnet, with a local Gaian stand-in that builds real testnet
 * transactions. Run with `pnpm --filter @podium/web test:live`.
 */
import { proveTreasury, usdcBalance } from "@podium/core";
import { Keypair } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type FakeGaian, VIETQR } from "../../../packages/gaian/test/fake-gaian";
import { makeTreasury, net, sign, startApp } from "./live-setup";

const log = (...a: unknown[]) => console.log("[flow]", ...a);
let fake: FakeGaian;
let P: Awaited<ReturnType<typeof startApp>>["P"];

beforeAll(async () => {
  ({ fake, P } = await startApp());
});
afterAll(() => fake?.close());

describe("Podium end to end on testnet", () => {
  it("treasury, run, approvals, bank and wallet payouts, close", async () => {
    const { treasury, ceo, admin, fin, signers } = await makeTreasury("60");
    const [stranger, chilean] = [Keypair.random(), Keypair.random()];
    await expect(
      P.createOrg({
        name: "Wrong",
        treasury: treasury!.publicKey(),
        threshold: 3,
        signers,
        proof: proveTreasury(treasury!, "Wrong"),
      }),
    ).rejects.toThrow(/threshold/);
    const org = await P.createOrg({
      name: "Build Your Bridge 2026",
      treasury: treasury!.publicKey(),
      threshold: 2,
      signers,
      proof: proveTreasury(treasury!, "Build Your Bridge 2026"),
    });
    log("org", org.id);
    await P.setGaianUser(org.id, "usr_fake");

    const run = await P.createRun(org.id, {
      title: "1st place",
      lines: [
        { name: "Linh Tran", amount: "20" },
        { name: "Rafael Souza", team: "Team Quipu", amount: "15" },
        { name: "Ana Reyes", team: "Team Quipu", amount: "15" },
        { name: "Tomás Vidal", amount: "5" },
      ],
    });
    const r0 = await P.getRun(run.id);
    log("run", r0?.number, r0?.total, "payout", r0?.payout_public, "open tx", r0?.open_tx);
    expect(r0?.total).toBe("55");
    const links = await P.claimLinks(run.id);
    const [linh, rafael, , tomas] = links.map((l) => l.token) as string[];

    // Two recipients act before the money is approved.
    const preview = await P.previewQr(linh!, VIETQR);
    log("preview", preview);
    expect(preview).toMatchObject({ country: "VN", holder: "NGUYEN VAN A" });
    await P.confirmQr(linh!, VIETQR);
    await P.claimToWallet(tomas!, chilean!.publicKey());
    await expect(P.claimToWallet(tomas!, "GNOTANADDRESS")).rejects.toThrow(/does not check out/);

    // Approvals: a stranger does not count, one signer is not enough.
    const xdr = r0!.fund_xdr;
    await expect(P.addApproval(run.id, sign(xdr, stranger!))).rejects.toThrow(/No valid signature/);
    const a1 = await P.addApproval(run.id, sign(xdr, ceo!));
    log("after CEO", a1);
    expect(a1.funded).toBe(false);
    const a2 = await P.addApproval(run.id, sign(xdr, admin!));
    log("after Admin", a2);
    expect(a2.funded).toBe(true);
    await expect(P.addApproval(run.id, sign(xdr, fin!))).rejects.toThrow(/funded/);
    expect(await usdcBalance(net, treasury!.publicKey())).toBe("5.0000000");

    const paid = await P.payReadyLines(run.id);
    log("paid", paid);
    // A recipient who confirms after funding is paid straight away.
    await P.confirmQr(rafael!, VIETQR);
    const lines = await P.getLines(run.id);
    log(
      "lines",
      lines.map((l) => [
        l.name,
        l.status,
        l.settlement_amount,
        l.fiat_amount,
        l.fiat_currency,
        l.stellar_tx,
      ]),
    );
    expect(lines.map((l) => l.status)).toEqual(["paid", "paid", "waiting", "claimable"]);
    expect(Number(lines[0]!.settlement_amount)).toBeLessThanOrEqual(20);

    const closed = await P.closeRun(run.id);
    log("closed", closed);
    const after = await P.getLines(run.id);
    expect(after[2]!.status).toBe("returned");
    const back = Number(await usdcBalance(net, treasury!.publicKey()));
    log("treasury after close", back);
    expect(back).toBeGreaterThanOrEqual(5 + 15);
    const events = await P.ledger(org.id);
    log(
      "ledger",
      events.map((e) => `${e.kind}${e.tx_hash ? ` ${e.tx_hash.slice(0, 8)}` : ""}`).reverse(),
    );
    expect(events.map((e) => e.kind)).toContain("run.funded");
  });
});
