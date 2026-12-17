import { Horizon, type Transaction } from "@stellar/stellar-sdk";
import type { PodiumNetwork } from "./network";

export type SubmitResult =
  | { ok: true; hash: string; ledger: number }
  | { ok: false; codes: { transaction?: string; operations?: string[] }; message: string };

export function horizon(net: PodiumNetwork) {
  return new Horizon.Server(net.horizonUrl);
}

type SubmitError = {
  response?: {
    status?: number;
    data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } };
  };
  message?: string;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Look a transaction up by hash; null when Horizon does not know it (yet). */
async function findTransaction(
  net: PodiumNetwork,
  hash: string,
): Promise<{ hash: string; ledger: number; successful: boolean } | null> {
  try {
    const r = await horizon(net).transactions().transaction(hash).call();
    return { hash: r.hash, ledger: r.ledger_attr, successful: r.successful };
  } catch {
    return null;
  }
}

/** A transaction's hash as hex, the form Horizon uses. */
export function txHashHex(tx: Transaction): string {
  return Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * What the ledger says about a transaction: applied, applied but failed,
 * or not there. Throws when Horizon cannot answer, so "missing" is only
 * ever a real answer: callers decide whether to pay again on it.
 */
export async function transactionStatus(
  net: PodiumNetwork,
  hash: string,
): Promise<"success" | "failed" | "missing"> {
  try {
    const r = await horizon(net).transactions().transaction(hash).call();
    return r.successful ? "success" : "failed";
  } catch (e) {
    if ((e as SubmitError).response?.status === 404) return "missing";
    throw e;
  }
}

/**
 * Submit and return Horizon's result codes instead of throwing.
 *
 * A timeout or 5xx from Horizon says nothing about whether the transaction
 * made it into a ledger. Resubmitting the same signed envelope is safe (Stellar
 * applies a transaction at most once), so on those errors this checks the hash
 * and resubmits, up to `attempts` times.
 */
export async function submit(
  net: PodiumNetwork,
  tx: Transaction,
  { attempts = 4, delayMs = 3000 }: { attempts?: number; delayMs?: number } = {},
): Promise<SubmitResult> {
  const hash = txHashHex(tx);
  let last = "submit failed";
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await horizon(net).submitTransaction(tx);
      return { ok: true, hash: r.hash, ledger: r.ledger };
    } catch (e: unknown) {
      const err = e as SubmitError;
      const codes = err.response?.data?.extras?.result_codes;
      const status = err.response?.status;
      const transient = !codes && (status === undefined || status >= 500);
      if (!transient) {
        // tx_bad_seq can mean this very transaction already landed: from a
        // lost response here, or an earlier process that stopped before it
        // recorded the result.
        if (codes?.transaction === "tx_bad_seq") {
          const found = await findTransaction(net, hash);
          if (found?.successful) return { ok: true, hash, ledger: found.ledger };
        }
        const c = codes ?? {};
        return { ok: false, codes: c, message: c.transaction ?? err.message ?? last };
      }
      last = err.message ?? last;
      await wait(delayMs * (i + 1));
      const found = await findTransaction(net, hash);
      if (found?.successful) return { ok: true, hash, ledger: found.ledger };
    }
  }
  return { ok: false, codes: {}, message: last };
}

/**
 * Wait until Horizon reports the account at `sequence` or later. Horizon can
 * answer with the old sequence for a moment after a submit; building the next
 * transaction from that read fails with tx_bad_seq.
 */
export async function waitForSequence(
  net: PodiumNetwork,
  accountId: string,
  sequence: string,
  { timeoutMs = 15000, stepMs = 700 }: { timeoutMs?: number; stepMs?: number } = {},
): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  const want = BigInt(sequence);
  while (Date.now() < until) {
    try {
      const acc = await horizon(net).loadAccount(accountId);
      if (BigInt(acc.sequenceNumber()) >= want) return true;
    } catch {
      // keep trying until the deadline
    }
    await wait(stepMs);
  }
  return false;
}

export async function usdcBalance(net: PodiumNetwork, accountId: string): Promise<string> {
  const acc = await horizon(net).loadAccount(accountId);
  const line = acc.balances.find(
    (b) =>
      "asset_code" in b &&
      b.asset_code === net.usdc.getCode() &&
      "asset_issuer" in b &&
      b.asset_issuer === net.usdc.getIssuer(),
  );
  return line ? line.balance : "0";
}

export async function friendbot(accountId: string): Promise<void> {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${encodeURIComponent(accountId)}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
}
