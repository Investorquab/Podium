/** Stellar amounts have 7 decimals. All arithmetic is done in integer stroops. */
const SCALE = 10_000_000n;
const AMOUNT_RE = /^(0|[1-9]\d{0,11})(\.\d{1,7})?$/;

export function isAmount(value: string): boolean {
  return AMOUNT_RE.test(value);
}

export function toStroops(value: string): bigint {
  if (!isAmount(value)) throw new Error(`Invalid amount: ${value}`);
  const [whole, frac = ""] = value.split(".");
  return BigInt(whole as string) * SCALE + BigInt(frac.padEnd(7, "0"));
}

export function fromStroops(stroops: bigint): string {
  if (stroops < 0n) throw new Error("Negative amount");
  const whole = stroops / SCALE;
  const frac = (stroops % SCALE).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function sumAmounts(values: string[]): string {
  return fromStroops(values.reduce((acc, v) => acc + toStroops(v), 0n));
}

/**
 * Split an amount by integer weights (for example a team prize split 50/30/20).
 * Parts are rounded down to the stroop; the remainder goes to the first parts,
 * so the parts always add up to exactly the total.
 */
export function splitAmount(total: string, weights: number[]): string[] {
  if (weights.length === 0) throw new Error("No shares");
  if (weights.some((w) => !Number.isInteger(w) || w <= 0))
    throw new Error("Shares must be positive integers");
  const t = toStroops(total);
  const sum = BigInt(weights.reduce((a, b) => a + b, 0));
  const parts = weights.map((w) => (t * BigInt(w)) / sum);
  let rest = t - parts.reduce((a, b) => a + b, 0n);
  for (let i = 0; rest > 0n; i = (i + 1) % parts.length, rest--)
    parts[i] = (parts[i] as bigint) + 1n;
  return parts.map(fromStroops);
}
