/**
 * H4: if the server stopped after the funding transaction landed but before
 * it recorded it (a crash, or a serverless time limit), the run stayed in
 * "funding" for good; and a fresh submit of the landed transaction answered
 * tx_bad_seq, which was reported as a failed funding. A run in that state
 * must recover to "funded", once, with the ledger as the judge.
 */
import { proveTreasury } from "@podium/core";
import { Keypair } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FakeGaian } from "../../../../packages/gaian/test/fake-gaian";
import { makeTreasury, sign, startApp } from "../live-setup";

let fake: FakeGaian;
let P: Awaited<ReturnType<typeof startApp>>["P"];
beforeAll(async () => {
  ({ fake, P } = await startApp());
});
afterAll(() => fake?.close());

describe("funding interrupted after it landed", () => {
  it("recovers a run left in funding, and logs the funding once", async () => {
    const t = await makeTreasury("10");
    const org = await P.createOrg({
      name: "Stuck funding",
      treasury: t.treasury.publicKey(),
      threshold: 2,
      signers: t.signers,
      proof: proveTreasury(t.treasury, "Stuck funding"),
    });
    const { id } = await P.createRun(org.id, { title: "Run", lines: [{ name: "A", amount: "2" }] });
    const r = (await P.getRun(id))!;
    await P.addApproval(id, sign(r.fund_xdr, t.ceo));
    expect((await P.addApproval(id, sign(r.fund_xdr, t.admin))).funded).toBe(true);
    const tx = (await P.getRun(id))!.fund_tx;

    // Rewind the database to how a crash right after the submit leaves it.
    const { db } = await import("../../src/lib/db");
    const d = await db();
    await d.query("update runs set status='funding', fund_tx=null where id=$1", [id]);
    await d.query("delete from events where run_id=$1 and kind='run.funded'", [id]);
    await d.query(
      "update approvals set created_at = now() - interval '5 minutes' where run_id=$1",
      [id],
    );

    await P.resumeFunding(id);
    const after = (await P.getRun(id))!;
    expect(after.status).toBe("funded");
    expect(after.fund_tx).toBe(tx);
    await P.resumeFunding(id); // a second refresh changes nothing
    const funded = await d.query("select 1 from events where run_id=$1 and kind='run.funded'", [
      id,
    ]);
    expect(funded.length).toBe(1);

    // The same, when the failed attempt put the run back to awaiting: the
    // next signature finds the landed transaction instead of failing.
    await d.query("update runs set status='awaiting', fund_tx=null where id=$1", [id]);
    await d.query("delete from events where run_id=$1 and kind='run.funded'", [id]);
    expect((await P.addApproval(id, sign(r.fund_xdr, t.fin))).funded).toBe(true);
    expect((await P.getRun(id))!.fund_tx).toBe(tx);
  });

  it("settles lines left in paying from the ledger, never paying twice", async () => {
    const t = await makeTreasury("10");
    const org = await P.createOrg({
      name: "Stuck lines",
      treasury: t.treasury.publicKey(),
      threshold: 2,
      signers: t.signers,
      proof: proveTreasury(t.treasury, "Stuck lines"),
    });
    const { id } = await P.createRun(org.id, {
      title: "Run",
      lines: [
        { name: "Landed", amount: "2" },
        { name: "Never sent", amount: "1" },
      ],
    });
    const [a, b] = await P.claimLinks(id);
    await P.claimToWallet(a!.token, Keypair.random().publicKey());
    await P.claimToWallet(b!.token, Keypair.random().publicKey());
    const { db } = await import("../../src/lib/db");
    const d = await db();
    const line = async (lid: string) =>
      (
        await d.query<{ status: string; stellar_tx: string | null }>(
          "select status, stellar_tx from lines where id=$1",
          [lid],
        )
      )[0]!;
    // "Never sent": the process stopped after locking it, before any submit.
    await d.query("update lines set status='paying' where id=$1", [b!.lineId]);
    const r = (await P.getRun(id))!;
    await P.addApproval(id, sign(r.fund_xdr, t.ceo));
    await P.addApproval(id, sign(r.fund_xdr, t.admin));
    await P.payReadyLines(id);
    expect((await line(a!.lineId)).status).toBe("claimable");
    const landedTx = (await line(a!.lineId)).stellar_tx;

    // "Landed": the payment is on chain but the process stopped before recording it.
    await d.query("update lines set status='paying' where id=$1", [a!.lineId]);
    await d.query("delete from events where line_id=$1 and kind='line.claimable'", [a!.lineId]);
    await d.query("update lines set updated_at = now() - interval '5 minutes' where run_id=$1", [
      id,
    ]);
    await P.resumeLines(id);
    await P.resumeLines(id);
    expect(await line(a!.lineId)).toEqual({ status: "claimable", stellar_tx: landedTx });
    const logged = await d.query(
      "select 1 from events where line_id=$1 and kind='line.claimable'",
      [a!.lineId],
    );
    expect(logged.length).toBe(1);
    // The one never sent goes back to be paid, and is paid once.
    expect((await line(b!.lineId)).status).toBe("wallet");
    await P.payReadyLines(id);
    expect((await line(b!.lineId)).status).toBe("claimable");

    // A transaction the ledger has never seen waits while it could still land...
    const unknown = "ab".repeat(32);
    await d.query(
      "update lines set status='paying', stellar_tx=$2, pending_until=now() + interval '5 minutes', updated_at=now() - interval '5 minutes' where id=$1",
      [b!.lineId, unknown],
    );
    await P.resumeLines(id);
    expect((await line(b!.lineId)).status).toBe("paying");
    // ...and goes back to be paid once it no longer can.
    await d.query(
      "update lines set pending_until=now() - interval '5 minutes', updated_at=now() - interval '5 minutes' where id=$1",
      [b!.lineId],
    );
    await P.resumeLines(id);
    expect(await line(b!.lineId)).toEqual({ status: "wallet", stellar_tx: null });
  });
});
