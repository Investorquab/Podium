/**
 * A local stand-in for Gaian's v2 gateway, built from its API reference.
 * It checks the HMAC signature exactly like the gateway describes, so the
 * client's signing is tested for real.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Account, type Asset, Memo, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { canonicalBody, requestSignature } from "../src/sign";

export const FAKE_KEY = "gaian_pub_test";
export const FAKE_SECRET = "gaian_secret_test";
export const DEPOSIT = "GCLWGQPMKXQSPF776IU33AH4PZNOOWNAWGGKVTBQMIC5IMKUNP3E6NVU";
const RATES: Record<string, number> = { VN: 25_000, BR: 5.5, PH: 58 };

export const VIETQR =
  "00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B";
export const PIX =
  "00020126380014br.gov.bcb.pix0116test@example.com520400005303986540525.005802BR5913FULANO DE TAL6009SAO PAULO62070503***6304EC18";

export interface FakeGaian {
  url: string;
  server: Server;
  calls: {
    method: string;
    path: string;
    body: unknown;
    headers: Record<string, string | string[] | undefined>;
  }[];
  close(): Promise<void>;
}

export async function startFakeGaian(opts: {
  passphrase: string;
  usdc: Asset;
  /** Deposit account; a real testnet account with a USDC trustline for live tests. */
  deposit?: string;
  /** Load the payer's real sequence number (live tests); defaults to "1". */
  loadSequence?: (address: string) => Promise<string>;
}): Promise<FakeGaian> {
  const deposit = opts.deposit ?? DEPOSIT;
  const calls: FakeGaian["calls"] = [];
  const quotes = new Map<string, { amount: string; from: string; country: string; fiat: number }>();
  const orders = new Map<
    string,
    { status: number; outcome?: string; amount: string; memo: string }
  >();
  let n = 0;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
    });
    req.on("end", async () => {
      const url = new URL(req.url ?? "/", "http://x");
      const send = (code: number, body: unknown) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const ok = (data: unknown) => send(200, { success: true, requestId: "req_fake", data });
      const err = (code: number, c: string, m: string) =>
        send(code, { success: false, requestId: "req_fake", error: { code: c, message: m } });
      if (!req.headers["x-request-id"])
        return send(400, { message: "missing required header: X-Request-ID" });
      const body = raw ? JSON.parse(raw) : undefined;
      const expected = requestSignature(FAKE_SECRET, {
        apiKey: String(req.headers["x-gaian-key"]),
        method: req.method ?? "",
        path: url.pathname,
        query: url.search.slice(1),
        body: body ? canonicalBody(body) : "",
        timestamp: String(req.headers["x-gaian-timestamp"]),
      });
      if (req.headers["x-gaian-key"] !== FAKE_KEY || req.headers["x-gaian-signature"] !== expected)
        return send(401, { message: "Signature verification failed" });
      if (raw && raw !== canonicalBody(body))
        return send(401, { message: "Signature verification failed" });
      calls.push({ method: req.method ?? "", path: url.pathname, body, headers: req.headers });
      const p = url.pathname;
      if (p === "/api/v2/users" && req.method === "POST") return ok({ userId: `usr_${++n}` });
      if (/^\/api\/v2\/users\/[^/]+\/wallets$/.test(p))
        return ok({ address: body.address, isPrimary: n === 1 });
      if (/^\/api\/v2\/users\/[^/]+\/markets$/.test(p))
        return ok({
          markets: {
            VN: { status: "APPROVED" },
            BR: { status: "APPROVED" },
            PH: { status: "PENDING" },
          },
        });
      const qr = (s: string) => {
        if (s === VIETQR)
          return {
            isValid: true,
            encodedString: s,
            country: "VN",
            qrProvider: "VIETQR",
            bankBin: "970407",
            accountNumber: "0000000000",
            beneficiaryName: "NGUYEN VAN A",
            bankName: "Techcombank",
          };
        if (s === PIX)
          return {
            isValid: true,
            encodedString: s,
            country: "BR",
            qrProvider: "PIX",
            bankBin: "",
            accountNumber: "test@example.com",
            amount: 25,
            currency: "BRL",
            beneficiaryName: "FULANO DE TAL",
          };
        return null;
      };
      if (p === "/api/v2/parseQr") {
        const info = qr(body.qrString);
        return info ? ok(info) : err(400, "QR_INVALID", "QR could not be decoded");
      }
      if (p === "/api/v2/quote") {
        const info = qr(body.qrString);
        if (!info) return err(400, "QR_INVALID", "QR could not be decoded");
        if (body.chainId !== 148 || body.settlementCurrency !== "USDC")
          return err(400, "VALIDATION_FAILED", "chain");
        const rate = RATES[info.country] as number;
        const usd = body.amount / rate;
        const fee = Math.max(usd * 0.01, 0.5);
        const settlement = (usd + fee).toFixed(6);
        const quoteId = `qt_${++n}`;
        quotes.set(quoteId, {
          amount: settlement,
          from: body.fromAddress,
          country: info.country,
          fiat: body.amount,
        });
        return ok({
          quoteId,
          route: { routeId: 1 },
          fiatAmount: body.amount,
          fiatCurrency: info.country === "VN" ? "VND" : "BRL",
          settlementAmount: settlement,
          settlementCurrency: "USDC",
          chainId: 148,
          exchangeRate: String(rate),
          protocolFeeUsd: fee.toFixed(2),
          minimumFeeUsd: "0.50",
          qrInfo: info,
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          settlementBaseUsd: usd.toFixed(6),
          tenantFeeUsd: "0",
        });
      }
      if (p === "/api/v2/orders" && req.method === "POST") {
        const q = quotes.get(body.quoteId);
        if (!q) return err(409, "CONFLICT", "Quote has expired, request a new one");
        quotes.delete(body.quoteId);
        const orderId = `ord_${++n}`;
        const memo = orderId.replace("ord_", "m");
        const expires = Math.floor(Date.now() / 1000) + 120;
        const seq = opts.loadSequence ? await opts.loadSequence(q.from) : "1";
        const tx = new TransactionBuilder(new Account(q.from, seq), {
          fee: "100",
          networkPassphrase: opts.passphrase,
          timebounds: { minTime: 0, maxTime: expires },
        })
          .addOperation(
            Operation.payment({
              destination: deposit,
              asset: opts.usdc,
              amount: Number(q.amount).toFixed(7),
            }),
          )
          .addMemo(Memo.text(memo))
          .build();
        orders.set(orderId, {
          status: 1,
          outcome: req.headers["x-sandbox-outcome"] as string,
          amount: q.amount,
          memo,
        });
        return ok({
          orderId,
          status: 1,
          statusLabel: "awaiting_deposit",
          chainId: 148,
          depositAddress: deposit,
          encodedTransaction: tx.toXDR(),
          expiresAt: new Date(expires * 1000).toISOString(),
          memo,
          settlementAmount: q.amount,
          settlementCurrency: "USDC",
          tokenAddress: `USDC:${opts.usdc.getIssuer()}`,
          settlementAmountBaseUnits: String(Math.round(Number(q.amount) * 1e7)),
        });
      }
      const verify = /^\/api\/v2\/orders\/([^/]+)\/verify$/.exec(p);
      if (verify) {
        const o = orders.get(verify[1] as string);
        if (!o) return err(404, "NOT_FOUND", "Resource not found");
        o.status = o.outcome === "fail" ? 20 : 10;
        return ok({
          orderId: verify[1],
          status: 1,
          statusLabel: "verified",
          transactionHash: body.transactionHash,
          message: "Transaction verified successfully",
        });
      }
      const status = /^\/api\/v2\/orders\/([^/]+)$/.exec(p);
      if (status && req.method === "GET") {
        const o = orders.get(status[1] as string);
        if (!o) return err(404, "NOT_FOUND", "Resource not found");
        const label =
          { 1: "awaiting_deposit", 10: "completed", 20: "failed" }[o.status] ?? "unknown";
        return ok({
          orderId: status[1],
          status: o.status,
          statusLabel: label,
          chainId: 148,
          fiatAmount: 0,
          fiatCurrency: "VND",
          settlementAmount: o.amount,
          settlementCurrency: "USDC",
          exchangeRate: "25000",
          createdAt: "",
          updatedAt: "",
        });
      }
      return err(404, "NOT_FOUND", "no route");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    server,
    calls,
    close: () => new Promise((r) => server.close(() => r())),
  };
}
