import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network.js";
import { buildFundRun } from "../src/run.js";
import { checkSignatures, mergeApprovals } from "../src/signatures.js";
import { account, keys } from "./helpers.js";

const [ceo, admin, fin, payout, treasury, stranger] = keys(6) as Keypair[];
const signers = [ceo!, admin!, fin!].map((k) => ({ publicKey: k.publicKey(), weight: 1 }));
const P = TESTNET.passphrase;

function approval(total = "10") {
  return buildFundRun(account(payout!), {
    net: TESTNET,
    treasury: treasury!.publicKey(),
    total,
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  });
}
function signedBy(xdr: string, ...kps: Keypair[]) {
  const t = TransactionBuilder.fromXDR(xdr, P);
  t.sign(...kps);
  return t.toXDR();
}

describe("approval signatures", () => {
  it("counts each signer once and reaches 2 of 3", () => {
    const base = approval().toXDR();
    const { check } = mergeApprovals(
      base,
      [signedBy(base, ceo!), signedBy(base, ceo!), signedBy(base, admin!)],
      signers,
      P,
    );
    expect(check.weight).toBe(2);
    expect(check.signedBy.sort()).toEqual([ceo!.publicKey(), admin!.publicKey()].sort());
  });

  it("ignores signatures from people who are not signers", () => {
    const base = approval().toXDR();
    const { check } = mergeApprovals(base, [signedBy(base, stranger!, ceo!)], signers, P);
    expect(check.weight).toBe(1);
  });

  it("refuses an envelope for a different transaction (e.g. a changed amount)", () => {
    const base = approval("10").toXDR();
    const other = approval("10000").toXDR();
    expect(() => mergeApprovals(base, [signedBy(other, ceo!)], signers, P)).toThrow(
      /not the approved/,
    );
  });

  it("refuses a forged signature that copies a signer's hint", () => {
    const tx = approval();
    const forged = stranger!.signDecorated(tx.hash());
    const fake = { hint: { value: ceo!.signatureHint() }, signature: forged.signature };
    tx.addDecoratedSignature(fake as unknown as typeof forged);
    const check = checkSignatures(tx, signers);
    expect(check.weight).toBe(0);
    expect(check.rejected).toBe(1);
  });

  it("produces an envelope the network would accept as 2 of 3 plus the payout key", () => {
    const base = approval().toXDR();
    const { tx } = mergeApprovals(base, [signedBy(base, ceo!), signedBy(base, fin!)], signers, P);
    tx.sign(payout!);
    expect(tx.signatures).toHaveLength(3);
    expect(
      Keypair.fromPublicKey(payout!.publicKey()).verify(
        tx.hash(),
        tx.signatures[2]!.signature.value,
      ),
    ).toBe(true);
  });
});
