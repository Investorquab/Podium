export interface Sep7Options {
  xdr: string;
  passphrase: string;
  /** Where the wallet POSTs the signed envelope (`xdr=` form field). */
  callback?: string;
  /** Shown by the wallet; at most 300 characters. */
  msg?: string;
  originDomain?: string;
}

/** SEP-7 `tx` URI that asks any compatible wallet to sign the approval. */
export function sep7TxUri(o: Sep7Options): string {
  const p = new URLSearchParams();
  p.set("xdr", o.xdr);
  if (o.callback) p.set("callback", `url:${o.callback}`);
  p.set("network_passphrase", o.passphrase);
  if (o.msg) {
    if (o.msg.length > 300) throw new Error("SEP-7 msg longer than 300 characters");
    p.set("msg", o.msg);
  }
  if (o.originDomain) p.set("origin_domain", o.originDomain);
  return `web+stellar:tx?${p.toString().replace(/\+/g, "%20")}`;
}

export function parseSep7(uri: string): Record<string, string> {
  if (!uri.startsWith("web+stellar:tx?")) throw new Error("Not a SEP-7 tx URI");
  return Object.fromEntries(new URLSearchParams(uri.slice("web+stellar:tx?".length)));
}
