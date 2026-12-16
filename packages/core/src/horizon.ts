import { Horizon, type Transaction } from "@stellar/stellar-sdk";
import type { PodiumNetwork } from "./network.js";

export type SubmitResult =
  | { ok: true; hash: string; ledger: number }
  | { ok: false; codes: { transaction?: string; operations?: string[] }; message: string };

export function horizon(net: PodiumNetwork) {
  return new Horizon.Server(net.horizonUrl);
}

/** Submit and return Horizon's result codes instead of throwing. */
export async function submit(net: PodiumNetwork, tx: Transaction): Promise<SubmitResult> {
  try {
    const r = await horizon(net).submitTransaction(tx);
    return { ok: true, hash: r.hash, ledger: r.ledger };
  } catch (e: unknown) {
    const err = e as {
      response?: {
        data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } };
      };
      message?: string;
    };
    const codes = err.response?.data?.extras?.result_codes ?? {};
    return { ok: false, codes, message: codes.transaction ?? err.message ?? "submit failed" };
  }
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
