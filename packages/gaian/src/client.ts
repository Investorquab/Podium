import { randomUUID } from "node:crypto";
import { canonicalBody, requestSignature } from "./sign";
import type {
  KycSubmission,
  Markets,
  OrderStatus,
  PlacedOrder,
  QrInfo,
  Quote,
  SandboxOutcome,
  VerifiedOrder,
} from "./types";
import { STELLAR_CHAIN_ID } from "./types";

export class GaianError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "GaianError";
  }
}

export interface GaianConfig {
  baseUrl: string;
  apiKey: string;
  secret: string;
  fetch?: typeof fetch;
  /** Clock override for tests (unix seconds). */
  now?: () => number;
  timeoutMs?: number;
  /** Treat this gateway as a sandbox (tests); by default, a URL containing "sandbox". */
  sandbox?: boolean;
}

export const GAIAN_SANDBOX_URL = "https://sandbox.gaian.network";

export class GaianClient {
  private readonly f: typeof fetch;
  constructor(private readonly cfg: GaianConfig) {
    if (!cfg.apiKey || !cfg.secret) throw new Error("Gaian API key and secret are required");
    this.f = cfg.fetch ?? fetch;
  }

  get isSandbox() {
    return this.cfg.sandbox ?? this.cfg.baseUrl.includes("sandbox");
  }

  async request<T>(
    method: "GET" | "POST",
    path: string,
    opts: { body?: Record<string, unknown>; query?: string; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const body = canonicalBody(opts.body);
    const query = opts.query ?? "";
    const timestamp = String(this.cfg.now ? this.cfg.now() : Math.floor(Date.now() / 1000));
    const signature = requestSignature(this.cfg.secret, {
      apiKey: this.cfg.apiKey,
      method,
      path,
      query,
      body,
      timestamp,
    });
    const url = `${this.cfg.baseUrl}${path}${query ? `?${query}` : ""}`;
    const res = await this.f(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Gaian-Key": this.cfg.apiKey,
        "X-Gaian-Signature": signature,
        "X-Gaian-Timestamp": timestamp,
        "X-Request-ID": randomUUID(),
        ...opts.headers,
      },
      body: body || undefined,
      signal: AbortSignal.timeout(this.cfg.timeoutMs ?? 20_000),
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new GaianError(res.status, "BAD_RESPONSE", `Gaian returned non-JSON (${res.status})`);
    }
    if (!res.ok || json.success === false) {
      const err = (json.error ?? {}) as { code?: string; message?: string };
      throw new GaianError(
        res.status,
        err.code ?? `HTTP_${res.status}`,
        err.message ?? (json.message as string) ?? `Gaian request failed (${res.status})`,
        json.requestId as string | undefined,
      );
    }
    return (json.data ?? json) as T;
  }

  createUser() {
    return this.request<{ userId: string }>("POST", "/api/v2/users");
  }

  linkWallet(userId: string, address: string) {
    return this.request<{ address: string; isPrimary: boolean }>(
      "POST",
      `/api/v2/users/${enc(userId)}/wallets`,
      {
        body: { address, chain: "stellar" },
      },
    );
  }

  submitKyc(userId: string, kyc: KycSubmission) {
    return this.request<{ kycStatus: string; userId: string }>(
      "POST",
      `/api/v2/users/${enc(userId)}/kyc`,
      {
        body: kyc,
      },
    );
  }

  async markets(userId: string): Promise<Markets> {
    const d = await this.request<{ markets: Markets }>(
      "GET",
      `/api/v2/users/${enc(userId)}/markets`,
    );
    return d.markets;
  }

  parseQr(qrString: string, country?: string) {
    return this.request<QrInfo>("POST", "/api/v2/parseQr", { body: { qrString, country } });
  }

  quote(q: {
    qrString: string;
    amount: number;
    userId: string;
    fromAddress: string;
    country?: string;
  }) {
    return this.request<Quote>("POST", "/api/v2/quote", {
      body: { ...q, chainId: STELLAR_CHAIN_ID, settlementCurrency: "USDC" },
    });
  }

  async placeOrder(
    quoteId: string,
    opts: { sourceAsset?: "USDC" | "XLM"; sandboxOutcome?: SandboxOutcome } = {},
  ) {
    if (opts.sandboxOutcome && !this.isSandbox) throw new Error("Sandbox outcomes only in sandbox");
    return this.request<PlacedOrder>("POST", "/api/v2/orders", {
      body: { quoteId, sourceAsset: opts.sourceAsset },
      headers: opts.sandboxOutcome ? { "x-sandbox-outcome": opts.sandboxOutcome } : undefined,
    });
  }

  verifyOrder(orderId: string, transactionHash: string) {
    return this.request<VerifiedOrder>("POST", `/api/v2/orders/${enc(orderId)}/verify`, {
      body: { transactionHash },
    });
  }

  orderStatus(orderId: string) {
    return this.request<OrderStatus>("GET", `/api/v2/orders/${enc(orderId)}`);
  }
}

const enc = (s: string) => {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(s)) throw new Error(`Unsafe id: ${s}`);
  return s;
};
