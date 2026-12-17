/**
 * F-1: anyone could register someone else's multisig account as their own
 * Podium organisation, becoming its Podium admin and blocking the real owner
 * ("already registered"). Registration must prove control of the account.
 */
import { buildTreasurySetup, friendbot, horizon, submit } from "@podium/core";
import { Keypair } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FakeGaian } from "../../../../packages/gaian/test/fake-gaian";
import { net, startApp } from "../live-setup";

let fake: FakeGaian;
let P: Awaited<ReturnType<typeof startApp>>["P"];
beforeAll(async () => {
  ({ fake, P } = await startApp());
});
afterAll(() => fake?.close());

describe("organisation registration", () => {
  it("refuses to register a treasury the caller cannot prove they control", async () => {
    // The victim sets up a 2-of-3 treasury outside Podium.
    const [treasury, a, b, c] = Array.from({ length: 4 }, () => Keypair.random()) as Keypair[];
    await friendbot(treasury!.publicKey());
    const signers = [a!, b!, c!].map((k, i) => ({
      publicKey: k.publicKey(),
      weight: 1,
      role: ["CEO", "Admin", "Finance"][i] as string,
    }));
    const setup = buildTreasurySetup(await horizon(net).loadAccount(treasury!.publicKey()), {
      rule: { signers, threshold: 2 },
      net,
    });
    setup.sign(treasury!);
    expect((await submit(net, setup)).ok).toBe(true);

    // The attacker only reads the public account from the ledger and registers it.
    const attempt = P.createOrg({
      name: "Victim Org",
      treasury: treasury!.publicKey(),
      threshold: 2,
      signers,
    });
    await expect(attempt).rejects.toThrow(/prove|proof|sign/i);

    // A forged proof (signed by a key that is not the treasury) is refused too.
    const msg = P.registrationMessage(treasury!.publicKey(), "Victim Org");
    const forged = Buffer.from(Keypair.random().sign(Buffer.from(msg))).toString("base64");
    await expect(
      P.createOrg({
        name: "Victim Org",
        treasury: treasury!.publicKey(),
        threshold: 2,
        signers,
        proof: forged,
      }),
    ).rejects.toThrow(/prove|proof|sign/i);

    // The owner, holding the treasury's own key, can register.
    const proof = Buffer.from(treasury!.sign(Buffer.from(msg))).toString("base64");
    const org = await P.createOrg({
      name: "Victim Org",
      treasury: treasury!.publicKey(),
      threshold: 2,
      signers,
      proof,
    });
    expect(org.id).toMatch(/^org_/);
  });
});
