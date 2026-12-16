import "server-only";
import { friendbot, horizon, TESTNET } from "@podium/core";
import { Keypair } from "@stellar/stellar-sdk";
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
  } catch {
    await friendbot(op.publicKey());
  }
  return op;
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
