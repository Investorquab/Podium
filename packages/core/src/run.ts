import {
  Claimant,
  Memo,
  Operation,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { isAmount, toStroops } from "./money.js";
import type { PodiumNetwork, SourceAccount } from "./network.js";

/**
 * A payout run moves money in three steps:
 *
 * 1. Open: Podium's operator account creates the run's payout account with
 *    sponsored reserves, a USDC trustline and a little XLM for fees. No
 *    treasury money moves.
 * 2. Fund: one payment of exactly the run's total from the treasury to the
 *    payout account. Its source account is the payout account, so approving
 *    one run never invalidates another run's signatures. It needs the
 *    treasury's threshold of signatures and expires at `expiresAt`.
 * 3. Close: leftover USDC back to the treasury, trustline removed, account
 *    merged into the operator (which paid its XLM).
 */

export interface OpenRunOptions {
  net: PodiumNetwork;
  payout: string;
  /** XLM the payout account keeps for transaction fees. */
  feeBudgetXlm?: string;
  fee?: string;
}

export function buildOpenRun(operator: SourceAccount, opts: OpenRunOptions): Transaction {
  return new TransactionBuilder(operator, {
    fee: opts.fee ?? "1000",
    networkPassphrase: opts.net.passphrase,
  })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: opts.payout }))
    .addOperation(
      Operation.createAccount({
        destination: opts.payout,
        startingBalance: opts.feeBudgetXlm ?? "2",
      }),
    )
    .addOperation(Operation.changeTrust({ asset: opts.net.usdc, source: opts.payout }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: opts.payout }))
    .setTimeout(300)
    .build();
}

export interface FundRunOptions {
  net: PodiumNetwork;
  treasury: string;
  total: string;
  /** Unix seconds after which the approval is void. */
  expiresAt: number;
  /** Short memo, e.g. the run's reference. */
  memo?: string;
  fee?: string;
}

export function buildFundRun(payout: SourceAccount, opts: FundRunOptions): Transaction {
  if (!isAmount(opts.total) || toStroops(opts.total) <= 0n) throw new Error("Invalid total");
  const now = Math.floor(Date.now() / 1000);
  if (opts.expiresAt <= now) throw new Error("Expiry is in the past");
  const b = new TransactionBuilder(payout, {
    fee: opts.fee ?? "1000",
    networkPassphrase: opts.net.passphrase,
    timebounds: { minTime: 0, maxTime: opts.expiresAt },
  }).addOperation(
    Operation.payment({
      source: opts.treasury,
      destination: payout.accountId(),
      asset: opts.net.usdc,
      amount: opts.total,
    }),
  );
  if (opts.memo) b.addMemo(memoText(opts.memo));
  return b.build();
}

export interface ClaimableOptions {
  net: PodiumNetwork;
  operator: string;
  treasury: string;
  recipient: string;
  amount: string;
  /** Unix seconds: the recipient may claim before it, the treasury after it. */
  deadline: number;
  fee?: string;
}

/** Claimable balance for a recipient Gaian can't pay; its reserve is sponsored by the operator. */
export function buildClaimable(payout: SourceAccount, opts: ClaimableOptions): Transaction {
  const d = String(opts.deadline);
  return new TransactionBuilder(payout, {
    fee: opts.fee ?? "1000",
    networkPassphrase: opts.net.passphrase,
  })
    .addOperation(
      Operation.beginSponsoringFutureReserves({
        source: opts.operator,
        sponsoredId: payout.accountId(),
      }),
    )
    .addOperation(
      Operation.createClaimableBalance({
        asset: opts.net.usdc,
        amount: opts.amount,
        claimants: [
          new Claimant(opts.recipient, Claimant.predicateBeforeAbsoluteTime(d)),
          new Claimant(
            opts.treasury,
            Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(d)),
          ),
        ],
      }),
    )
    .addOperation(Operation.endSponsoringFutureReserves({}))
    .setTimeout(300)
    .build();
}

export interface CloseRunOptions {
  net: PodiumNetwork;
  treasury: string;
  operator: string;
  /** The payout account's USDC balance now. */
  usdcLeft: string;
  fee?: string;
}

export function buildCloseRun(payout: SourceAccount, opts: CloseRunOptions): Transaction {
  const b = new TransactionBuilder(payout, {
    fee: opts.fee ?? "1000",
    networkPassphrase: opts.net.passphrase,
  });
  if (toStroops(opts.usdcLeft) > 0n) {
    b.addOperation(
      Operation.payment({
        destination: opts.treasury,
        asset: opts.net.usdc,
        amount: opts.usdcLeft,
      }),
    );
  }
  return b
    .addOperation(Operation.changeTrust({ asset: opts.net.usdc, limit: "0" }))
    .addOperation(Operation.accountMerge({ destination: opts.operator }))
    .setTimeout(300)
    .build();
}

export function memoText(text: string): Memo {
  if (new TextEncoder().encode(text).length > 28) throw new Error("Memo longer than 28 bytes");
  return Memo.text(text);
}
