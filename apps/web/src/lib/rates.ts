/**
 * The rate receipt for a bank payout: what Gaian paid per USDC, and how that
 * compares with the market reference recorded at payout time (Reflector),
 * when there is one. USDC is counted as one US dollar.
 */
export interface RateReceipt {
  currency: string;
  /** Units of the currency paid per USDC sent to Gaian. */
  gaian: number;
  /** Units per USD on Reflector when the payout was quoted, if it lists the currency. */
  market: number | null;
  marketAt: string | null;
  /** Gaian against the market, in percent; negative means fewer units than the market. */
  difference: number | null;
}

export function rateReceipt(line: {
  fiat_amount: string | null;
  fiat_currency: string | null;
  settlement_amount: string | null;
  ref_rate: string | null;
  ref_at: string | null;
}): RateReceipt | null {
  const usdc = Number(line.settlement_amount);
  const paid = Number(line.fiat_amount);
  if (!line.fiat_currency || !(usdc > 0) || !(paid > 0)) return null;
  const gaian = paid / usdc;
  const market = line.ref_rate && Number(line.ref_rate) > 0 ? Number(line.ref_rate) : null;
  return {
    currency: line.fiat_currency,
    gaian,
    market,
    marketAt: market ? line.ref_at : null,
    difference: market ? ((gaian - market) / market) * 100 : null,
  };
}

export function rateNumber(n: number, locale: string): string {
  return n.toLocaleString(locale, { maximumFractionDigits: n >= 100 ? 0 : 4 });
}

export function percent(n: number, locale: string): string {
  return n.toLocaleString(locale, { maximumFractionDigits: 1, signDisplay: "always" });
}
