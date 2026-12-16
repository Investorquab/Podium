import {
  type FeeBumpTransaction,
  Keypair,
  type Transaction,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";

const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

function signerFor(
  signers: Signer[],
  hash: Uint8Array,
  sig: xdr.DecoratedSignature,
): Signer | undefined {
  return signers.find((s) => {
    const kp = Keypair.fromPublicKey(s.publicKey);
    return eq(kp.signatureHint(), sig.hint.value) && kp.verify(hash, sig.signature.value);
  });
}

import type { Signer } from "./treasury.js";

export interface SignatureCheck {
  /** Signers whose valid signature is on the envelope. */
  signedBy: string[];
  /** Total weight of those signers. */
  weight: number;
  /** Signatures that matched no signer or did not verify. */
  rejected: number;
}

function parse(xdrB64: string, passphrase: string): Transaction {
  const tx = TransactionBuilder.fromXDR(xdrB64, passphrase) as Transaction | FeeBumpTransaction;
  if ("innerTransaction" in tx) throw new Error("Fee-bump envelopes are not accepted");
  return tx;
}

/** Which of `signers` validly signed `tx`. Checks every signature against the tx hash. */
export function checkSignatures(tx: Transaction, signers: Signer[]): SignatureCheck {
  const hash = tx.hash();
  const found = new Map<string, number>();
  let rejected = 0;
  for (const sig of tx.signatures) {
    const match = signerFor(signers, hash, sig);
    if (match) found.set(match.publicKey, match.weight);
    else rejected++;
  }
  return {
    signedBy: [...found.keys()],
    weight: [...found.values()].reduce((a, b) => a + b, 0),
    rejected,
  };
}

export interface MergeResult {
  tx: Transaction;
  check: SignatureCheck;
}

/**
 * Take the unsigned approval transaction and envelopes signed by approvers
 * (from SEP-7 callbacks or Freighter), check each one is the same
 * transaction, and keep only valid signer signatures, one per signer.
 */
export function mergeApprovals(
  baseXdr: string,
  signedXdrs: string[],
  signers: Signer[],
  passphrase: string,
): MergeResult {
  const base = parse(baseXdr, passphrase);
  const baseHash = base.hash();
  const keep = new Map<string, xdr.DecoratedSignature>();
  for (const signed of signedXdrs) {
    const env = parse(signed, passphrase);
    if (!eq(env.hash(), baseHash))
      throw new Error("A signed envelope is not the approved transaction");
    for (const sig of env.signatures) {
      const s = signerFor(signers, baseHash, sig);
      if (s && !keep.has(s.publicKey)) keep.set(s.publicKey, sig);
    }
  }
  const tx = parse(baseXdr, passphrase);
  for (const sig of keep.values()) tx.addDecoratedSignature(sig);
  return { tx, check: checkSignatures(tx, signers) };
}

/** Same transaction? Used to reject an approver who signs something else. */
export function sameTransaction(aXdr: string, bXdr: string, passphrase: string): boolean {
  return eq(parse(aXdr, passphrase).hash(), parse(bXdr, passphrase).hash());
}
