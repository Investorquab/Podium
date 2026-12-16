import { type Asset, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { GaianClient } from "./client";
import type { Quote } from "./types";

const SCALE = 10_000_000n;
function stroops(v: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(v.trim());
  if (!m) throw new Error(`Invalid amount: ${v}`);
  return BigInt(m[1] as string) * SCALE + BigInt((m[2] ?? "").padEnd(7, "0"));
}

export interface OrderTxExpectation {
  passphrase: string;
  /** The run's payout account: must be the transaction's source. */
  payout: string;
  depositAddress: string;
  memo: string;
  usdc: Asset;
  /** settlementAmount of the order. */
  amount: string;
  /** Most the line may spend in USDC; the order must fit inside it. */
  budget: string;
  /** Highest fee in stroops we accept. */
  maxFee?: number;
}

/**
 * Gaian returns an unsigned transaction for the payout account to sign.
 * Never sign it blindly: it must be one USDC payment of the order's amount,
 * from our payout account to Gaian's deposit address, with the order memo,
 * within the line's budget.
 */
export function checkOrderTransaction(xdrB64: string, e: OrderTxExpectation): Transaction {
  const tx = TransactionBuilder.fromXDR(xdrB64, e.passphrase) as Transaction;
  const fail = (why: string): never => {
    throw new Error(`Refusing to sign Gaian transaction: ${why}`);
  };
  if ("innerTransaction" in tx) fail("fee-bump envelope");
  if (tx.source !== e.payout) fail(`source is ${tx.source}, expected the run's payout account`);
  if (Number(tx.fee) > (e.maxFee ?? 100_000)) fail(`fee ${tx.fee} too high`);
  if (tx.operations.length !== 1) fail(`${tx.operations.length} operations, expected 1`);
  const op = tx.operations[0] as {
    type: string;
    source?: string;
    destination?: string;
    asset?: Asset;
    amount?: string;
  };
  if (op.type !== "payment") fail(`operation is ${op.type}`);
  if (op.source && op.source !== e.payout) fail("operation has another source");
  if (op.destination !== e.depositAddress) fail("destination is not the order's deposit address");
  if (!op.asset?.equals(e.usdc)) fail("asset is not USDC");
  if (stroops(op.amount ?? "0") !== stroops(e.amount))
    fail(`amount ${op.amount} differs from order ${e.amount}`);
  if (stroops(e.amount) > stroops(e.budget))
    fail(`order ${e.amount} exceeds line budget ${e.budget}`);
  const memo = tx.memo.value;
  const memoText =
    typeof memo === "string"
      ? memo
      : memo instanceof Uint8Array
        ? new TextDecoder().decode(memo)
        : "";
  if (tx.memo.type !== "text" || memoText !== e.memo) fail("memo does not match the order");
  return tx;
}

export interface BudgetQuoteInput {
  qrString: string;
  /** USDC the run approved for this line (fees included). */
  budget: string;
  userId: string;
  fromAddress: string;
  country?: string;
  /** Fiat amount fixed by the QR itself, if any. */
  qrAmount?: number;
}

/**
 * Gaian quotes in local currency. Find the largest whole fiat amount whose
 * settlement (fees included) fits the line's USDC budget: one probe quote
 * for the rate, then up to three tightening quotes.
 */
export async function quoteForBudget(client: GaianClient, input: BudgetQuoteInput): Promise<Quote> {
  const budget = stroops(input.budget);
  const ask = (amount: number) =>
    client.quote({
      qrString: input.qrString,
      amount,
      userId: input.userId,
      fromAddress: input.fromAddress,
      country: input.country,
    });
  if (input.qrAmount) {
    const q = await ask(input.qrAmount);
    if (stroops(q.settlementAmount) > budget)
      throw new Error(
        `QR asks ${Number(q.settlementAmount).toFixed(2)} USDC, more than the line's ${input.budget}`,
      );
    return q;
  }
  const probe = await ask(100_000);
  const rate = Number(probe.exchangeRate);
  if (!(rate > 0)) throw new Error("Gaian returned no exchange rate");
  const fee = Math.max(Number(probe.protocolFeeUsd), Number(probe.minimumFeeUsd));
  let amount = Math.floor((Number(input.budget) - fee) * rate);
  for (let i = 0; i < 4 && amount > 0; i++) {
    const q = await ask(amount);
    const s = stroops(q.settlementAmount);
    if (s <= budget) return q;
    const over = Number(s - budget) / Number(SCALE);
    amount = Math.floor(amount - over * Number(q.exchangeRate) - 1);
  }
  throw new Error("Could not fit a quote inside the line's budget");
}
