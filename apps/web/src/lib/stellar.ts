import "server-only";
import { friendbot, horizon, submit, TESTNET } from "@podium/core";
import { Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { requireEnv } from "./env";

export const net = TESTNET;

export function operator(): Keypair {
  return Keypair.fromSecret(requireEnv("OPERATOR_SECRET"));
}

/** Testnet only: make sure the operator account exists and has XLM for reserves and fees. */
export async function ensureOperator(): Promise<Keypair> {
  const op = operator();
  try {
    await horizon(net).loadAccount(op.publicKey());
    await refillXlm(op.publicKey(), 1000);
  } catch {
    await friendbot(op.publicKey());
  }
  return op;
}

/**
 * Testnet only: when an account runs low on XLM, open a fresh account with
 * friendbot and merge it in. Friendbot funds each account once, so this is
 * how a long-running demo keeps its treasury and operator stocked.
 */
export async function refillXlm(accountId: string, min: number): Promise<void> {
  const acc = await horizon(net).loadAccount(accountId);
  const xlm = Number(acc.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
  if (xlm >= min) return;
  const donor = Keypair.random();
  await friendbot(donor.publicKey());
  const tx = new TransactionBuilder(await horizon(net).loadAccount(donor.publicKey()), {
    fee: "1000",
    networkPassphrase: net.passphrase,
  })
    .addOperation(Operation.accountMerge({ destination: accountId }))
    .setTimeout(120)
    .build();
  tx.sign(donor);
  const r = await submit(net, tx);
  if (!r.ok) throw new Error(`Could not refill ${accountId}: ${r.message}`);
}

export interface OnChainTreasury {
  exists: boolean;
  masterWeight: number;
  medThreshold: number;
  signers: { key: string; weight: number }[];
  usdc: string;
}

export async function readTreasury(accountId: string): Promise<OnChainTreasury> {
  try {
    const a = await horizon(net).loadAccount(accountId);
    const usdcLine = a.balances.find(
      (b) =>
        "asset_code" in b &&
        b.asset_code === "USDC" &&
        "asset_issuer" in b &&
        b.asset_issuer === net.usdc.getIssuer(),
    );
    return {
      exists: true,
      masterWeight: a.signers.find((s) => s.key === accountId)?.weight ?? 0,
      medThreshold: a.thresholds.med_threshold,
      signers: a.signers
        .filter((s) => s.key !== accountId)
        .map((s) => ({ key: s.key, weight: s.weight })),
      usdc: usdcLine?.balance ?? "0",
    };
  } catch {
    return { exists: false, masterWeight: 0, medThreshold: 0, signers: [], usdc: "0" };
  }
}
