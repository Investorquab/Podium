/**
 * F-2: anyone could sign demo runs without limit; each one sends the demo
 * treasury's test USDC to fresh wallets and locks operator XLM in reserves,
 * so a script could empty the demo for every judge in minutes. Demo payouts
 * now have a global hourly cap, whoever asks.
 */
import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { beforeAll, describe, expect, it } from "vitest";

let D: typeof import("../../src/lib/demo");
let db: typeof import("../../src/lib/db").db;
beforeAll(async () => {
  Object.assign(process.env, {
    PGLITE_DIR: "memory://",
    KEY_ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
    DEMO_SIGNER_SECRETS: [1, 2, 3].map(() => Keypair.random().secret()).join(","),
  });
  D = await import("../../src/lib/demo");
  ({ db } = await import("../../src/lib/db"));
});

describe("demo drain", () => {
  it("stops paying demo runs once the hourly cap is reached, for every client", async () => {
    const d = await db();
    await d.query(
      "insert into orgs (id, name, treasury, threshold, admin_token_hash, is_demo) values ('org_demo','Demo',$1,2,'x',true)",
      [Keypair.random().publicKey()],
    );
    await d.query(
      `insert into runs (id, org_id, number, title, status, total, payout_public, payout_secret_enc, fund_xdr, expires_at, claim_deadline)
       values ('run_next','org_demo',1,'Next','awaiting','26',$1,'x','AAAA',now()+interval '1 day',now()+interval '30 days')`,
      [Keypair.random().publicKey()],
    );
    for (let i = 0; i < D.DEMO_RUNS_PER_HOUR; i++)
      await d.query("insert into events (org_id, kind) values ('org_demo','run.funded')");
    await expect(D.demoSign("run_next")).rejects.toMatchObject({
      status: 429,
      message: expect.stringMatching(/limit/),
    });
  });
});
