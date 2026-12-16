import {
  Asset,
  Operation,
  StrKey,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import type { PodiumNetwork, SourceAccount } from "./network";

export interface Signer {
  publicKey: string;
  weight: number;
  /** Label shown on signature lines, e.g. "CEO". */
  role?: string;
}

export interface TreasuryRule {
  signers: Signer[];
  /** Weight needed to move money (medium and high thresholds). */
  threshold: number;
}

export interface RuleCheck {
  ok: boolean;
  errors: string[];
  /** True when a single signer could move money alone. */
  singleSignerCanMove: boolean;
}

const G_KEY = /^G[A-Z2-7]{55}$/;

export function checkRule(rule: TreasuryRule): RuleCheck {
  const errors: string[] = [];
  const seen = new Map<string, string>();
  for (const [i, s] of rule.signers.entries()) {
    const who = s.role?.trim() || `Signer ${i + 1}`;
    if (!G_KEY.test(s.publicKey) || !StrKey.isValidEd25519PublicKey(s.publicKey))
      errors.push(`${who}: that is not a Stellar public key (G..., 56 characters)`);
    const first = seen.get(s.publicKey);
    if (first) errors.push(`${first} and ${who} have the same key; each signer needs their own`);
    else seen.set(s.publicKey, who);
    if (!Number.isInteger(s.weight) || s.weight < 1 || s.weight > 255)
      errors.push(`${who}: weight must be 1-255`);
  }
  if (rule.signers.length < 2) errors.push("A treasury needs at least two signers");
  if (rule.signers.length > 20) errors.push("Stellar allows at most 20 signers");
  const total = rule.signers.reduce((a, s) => a + s.weight, 0);
  if (!Number.isInteger(rule.threshold) || rule.threshold < 1 || rule.threshold > 255)
    errors.push("Threshold must be 1-255");
  if (rule.threshold > total) errors.push("Threshold is higher than all signers together");
  const singleSignerCanMove = rule.signers.some((s) => s.weight >= rule.threshold);
  if (singleSignerCanMove) errors.push("One signer could move money alone; raise the threshold");
  return { ok: errors.length === 0, errors, singleSignerCanMove };
}

export interface TreasurySetupOptions {
  rule: TreasuryRule;
  net: PodiumNetwork;
  /** Testnet only: buy this much test USDC on the DEX with the account's XLM before locking it. */
  buyTestUsdc?: string;
  fee?: string;
  timeoutSec?: number;
}

/**
 * One transaction that turns a fresh account into a Podium treasury:
 * USDC trustline, optional test USDC, the signers, then the master key off
 * and every threshold set to the rule's threshold. After it, only the
 * signers together can move money.
 */
export function buildTreasurySetup(
  account: SourceAccount,
  opts: TreasurySetupOptions,
): Transaction {
  const check = checkRule(opts.rule);
  if (!check.ok) throw new Error(check.errors.join("; "));
  if (opts.buyTestUsdc && opts.net.name !== "testnet") throw new Error("Test USDC only on testnet");
  const b = new TransactionBuilder(account, {
    fee: opts.fee ?? "1000",
    networkPassphrase: opts.net.passphrase,
  });
  b.addOperation(Operation.changeTrust({ asset: opts.net.usdc }));
  if (opts.buyTestUsdc) {
    b.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "5000",
        destination: account.accountId(),
        destAsset: opts.net.usdc,
        destAmount: opts.buyTestUsdc,
        path: [],
      }),
    );
  }
  for (const s of opts.rule.signers) {
    b.addOperation(
      Operation.setOptions({ signer: { ed25519PublicKey: s.publicKey, weight: s.weight } }),
    );
  }
  b.addOperation(
    Operation.setOptions({
      masterWeight: 0,
      lowThreshold: 1,
      medThreshold: opts.rule.threshold,
      highThreshold: opts.rule.threshold,
    }),
  );
  return b.setTimeout(opts.timeoutSec ?? 300).build();
}
