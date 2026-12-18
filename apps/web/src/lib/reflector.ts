import "server-only";
import {
  Account,
  Contract,
  Keypair,
  Networks,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

/**
 * A market reference rate for the rate receipt on bank payouts, from
 * Reflector's SEP-40 FX oracle on Stellar mainnet.
 *
 * Read only: the contract call is simulated, never submitted, so it needs no
 * account, key or fee. Mainnet is used because the testnet feed lists only a
 * few currencies. Reflector has no price for VND, THB or IDR; those payouts
 * show Gaian's rate without a reference instead of an invented one.
 * Contract and assets checked on 2026-12-18 (assets(), decimals(), base() = USD).
 */
export const REFLECTOR_FX = "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC";
const RPC_URL = "https://mainnet.sorobanrpc.com";
const COVERED = new Set(["BRL", "PHP", "ARS", "COP", "PEN"]);
const MAX_AGE_S = 900;
const CACHE_MS = 60_000;

export interface ReferenceRate {
  /** Units of the currency per 1 USD. */
  rate: number;
  /** When Reflector recorded the price. */
  at: Date;
}

const cache = new Map<string, { value: ReferenceRate; until: number }>();

export function reflectorCovers(currency: string): boolean {
  return COVERED.has(currency);
}

/** Reflector prices are USD per unit, scaled by 10^decimals; the receipt wants units per USD. */
export function toUnitsPerUsd(price: bigint, decimals: number): number {
  const usdPerUnit = Number(price) / 10 ** decimals;
  if (!(usdPerUnit > 0)) throw new Error("Reflector returned no usable price");
  return 1 / usdPerUnit;
}

async function simulate(method: string, args: xdr.ScVal[] = []): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), {
    fee: "100",
    networkPassphrase: Networks.PUBLIC,
  })
    .addOperation(new Contract(REFLECTOR_FX).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await new rpc.Server(RPC_URL).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`Reflector ${method}: ${sim.error}`);
  return scValToNative(sim.result?.retval as xdr.ScVal);
}

/** The market rate for a currency, or null when Reflector has none, it is stale, or it is slow. */
export async function referenceRate(currency: string): Promise<ReferenceRate | null> {
  if (!COVERED.has(currency)) return null;
  const hit = cache.get(currency);
  if (hit && hit.until > Date.now()) return hit.value;
  try {
    const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(currency)]);
    const work = Promise.all([simulate("decimals"), simulate("lastprice", [asset])]);
    const timeout = new Promise<never>((_, no) =>
      setTimeout(() => no(new Error("Reflector timed out")), 4000),
    );
    const [decimals, last] = (await Promise.race([work, timeout])) as [
      number,
      { price: bigint; timestamp: bigint } | undefined,
    ];
    if (!last) return null;
    const at = new Date(Number(last.timestamp) * 1000);
    if (Date.now() - at.getTime() > MAX_AGE_S * 1000) return null;
    const value = { rate: toUnitsPerUsd(last.price, Number(decimals)), at };
    cache.set(currency, { value, until: Date.now() + CACHE_MS });
    return value;
  } catch (e) {
    console.warn("Reflector reference rate unavailable:", (e as Error).message);
    return null;
  }
}

/** How Gaian's rate compares with the reference, in percent: negative means fewer units than the market. */
export function rateDifference(gaianRate: number, reference: number): number {
  return ((gaianRate - reference) / reference) * 100;
}
