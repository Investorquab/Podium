import { Asset, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GaianClient, GaianError } from "../src/client.js";
import { checkOrderTransaction, quoteForBudget } from "../src/payout.js";
import { canonicalBody, requestSignature, verifyWebhook } from "../src/sign.js";
import {
  DEPOSIT,
  FAKE_KEY,
  FAKE_SECRET,
  type FakeGaian,
  PIX,
  startFakeGaian,
  VIETQR,
} from "./fake-gaian.js";

const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const P = Networks.TESTNET;
let fake: FakeGaian;
let client: GaianClient;
const payout = Keypair.random().publicKey();

beforeAll(async () => {
  fake = await startFakeGaian({ passphrase: P, usdc });
  client = new GaianClient({ baseUrl: fake.url, apiKey: FAKE_KEY, secret: FAKE_SECRET });
});
afterAll(() => fake.close());

describe("request signing", () => {
  it("sorts top-level keys and drops undefined", () => {
    expect(canonicalBody({ b: 1, a: { z: 1, y: 2 }, c: undefined })).toBe(
      '{"a":{"z":1,"y":2},"b":1}',
    );
    expect(canonicalBody(undefined)).toBe("");
  });

  it("keeps base64 padding and uses the url alphabet", () => {
    const s = requestSignature("s", {
      apiKey: "k",
      method: "get",
      path: "/p",
      query: "",
      body: "",
      timestamp: "1",
    });
    expect(s).toMatch(/^[A-Za-z0-9_-]+=*$/);
    expect(s.endsWith("=")).toBe(true);
  });

  it("is accepted by a gateway that checks signatures, and rejected with the wrong secret", async () => {
    expect((await client.createUser()).userId).toMatch(/^usr_/);
    const bad = new GaianClient({ baseUrl: fake.url, apiKey: FAKE_KEY, secret: "wrong" });
    await expect(bad.createUser()).rejects.toMatchObject({ status: 401 });
  });

  it("sends a fresh X-Request-ID every time", async () => {
    await client.parseQr(VIETQR);
    await client.parseQr(VIETQR);
    const ids = fake.calls.slice(-2).map((c) => c.headers["x-request-id"]);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("refuses ids that could change the path", () => {
    expect(() => client.orderStatus("../users")).toThrow(/Unsafe id/);
  });
});

describe("payments", () => {
  it("parses a VietQR and shows the bank and holder", async () => {
    const q = await client.parseQr(VIETQR);
    expect(q).toMatchObject({
      country: "VN",
      beneficiaryName: "NGUYEN VAN A",
      bankName: "Techcombank",
    });
  });

  it("turns Gaian errors into GaianError with the code", async () => {
    const e = await client.parseQr("garbage").catch((x) => x);
    expect(e).toBeInstanceOf(GaianError);
    expect(e.code).toBe("QR_INVALID");
  });

  it("fits a quote inside the line's USDC budget, fees included", async () => {
    const q = await quoteForBudget(client, {
      qrString: VIETQR,
      budget: "200",
      userId: "usr_1",
      fromAddress: payout,
    });
    expect(Number(q.settlementAmount)).toBeLessThanOrEqual(200);
    expect(Number(q.settlementAmount)).toBeGreaterThan(199);
  });

  it("refuses a fixed-amount QR that costs more than the budget", async () => {
    await expect(
      quoteForBudget(client, {
        qrString: PIX,
        budget: "1",
        userId: "usr_1",
        fromAddress: payout,
        qrAmount: 25,
      }),
    ).rejects.toThrow(/more than the line/);
  });

  it("goes quote, order, check, verify, completed; a used quote is refused", async () => {
    const q = await quoteForBudget(client, {
      qrString: VIETQR,
      budget: "50",
      userId: "usr_1",
      fromAddress: payout,
    });
    const o = await client.placeOrder(q.quoteId);
    await expect(client.placeOrder(q.quoteId)).rejects.toMatchObject({ code: "CONFLICT" });
    const tx = checkOrderTransaction(o.encodedTransaction, {
      passphrase: P,
      payout,
      depositAddress: o.depositAddress,
      memo: o.memo ?? "",
      usdc,
      amount: o.settlementAmount,
      budget: "50",
    });
    expect(tx.operations).toHaveLength(1);
    await client.verifyOrder(o.orderId, "ab".repeat(32));
    expect((await client.orderStatus(o.orderId)).statusLabel).toBe("completed");
  });

  it("refuses the sandbox outcome header outside the sandbox", async () => {
    const q = await quoteForBudget(client, {
      qrString: VIETQR,
      budget: "20",
      userId: "usr_1",
      fromAddress: payout,
    });
    // The fake's URL has no "sandbox" in it, so it counts as production.
    await expect(client.placeOrder(q.quoteId, { sandboxOutcome: "fail" })).rejects.toThrow(
      /only in sandbox/,
    );
  });
});

describe("refusing bad Gaian transactions", () => {
  async function order(budget = "30") {
    const q = await quoteForBudget(client, {
      qrString: VIETQR,
      budget,
      userId: "usr_1",
      fromAddress: payout,
    });
    return client.placeOrder(q.quoteId);
  }
  const exp = (o: Awaited<ReturnType<typeof order>>, over: Record<string, unknown> = {}) => ({
    passphrase: P,
    payout,
    depositAddress: o.depositAddress,
    memo: o.memo ?? "",
    usdc,
    amount: o.settlementAmount,
    budget: "30",
    ...over,
  });

  it("refuses a different deposit address, memo, amount, source or budget", async () => {
    const o = await order();
    expect(() =>
      checkOrderTransaction(o.encodedTransaction, exp(o, { depositAddress: payout })),
    ).toThrow(/deposit address/);
    expect(() => checkOrderTransaction(o.encodedTransaction, exp(o, { memo: "other" }))).toThrow(
      /memo/,
    );
    expect(() => checkOrderTransaction(o.encodedTransaction, exp(o, { amount: "1" }))).toThrow(
      /amount/,
    );
    expect(() => checkOrderTransaction(o.encodedTransaction, exp(o, { payout: DEPOSIT }))).toThrow(
      /source/,
    );
    expect(() => checkOrderTransaction(o.encodedTransaction, exp(o, { budget: "1" }))).toThrow(
      /budget/,
    );
    expect(() =>
      checkOrderTransaction(o.encodedTransaction, exp(o, { usdc: new Asset("USDC", DEPOSIT) })),
    ).toThrow(/USDC/);
  });

  it("refuses a transaction with an extra operation", async () => {
    const o = await order();
    const tx = TransactionBuilder.fromXDR(o.encodedTransaction, P);
    const b = TransactionBuilder.cloneFrom(tx as never, { fee: "100" });
    b.addOperation(
      (await import("@stellar/stellar-sdk")).Operation.payment({
        destination: DEPOSIT,
        asset: usdc,
        amount: "1",
      }),
    );
    expect(() => checkOrderTransaction(b.build().toXDR(), exp(o))).toThrow(/2 operations/);
  });
});

describe("webhooks", () => {
  const secret = "whsec";
  const body = '{"orderId":"ord_1","status":10}';
  const now = 1_800_000_000;
  const sig = (t: string, b = body) =>
    `sha256=${require("node:crypto").createHmac("sha256", secret).update(`${t}.${b}`).digest("hex")}`;

  it("accepts a correctly signed, fresh delivery", () => {
    expect(
      verifyWebhook({
        secret,
        timestamp: String(now),
        rawBody: body,
        signature: sig(String(now)),
        now,
      }),
    ).toBe(true);
  });

  it("refuses tampered bodies, wrong secrets, old or missing timestamps", () => {
    const t = String(now);
    expect(
      verifyWebhook({ secret, timestamp: t, rawBody: `${body} `, signature: sig(t), now }),
    ).toBe(false);
    expect(
      verifyWebhook({ secret: "x", timestamp: t, rawBody: body, signature: sig(t), now }),
    ).toBe(false);
    const old = String(now - 3600);
    expect(verifyWebhook({ secret, timestamp: old, rawBody: body, signature: sig(old), now })).toBe(
      false,
    );
    expect(verifyWebhook({ secret, timestamp: null, rawBody: body, signature: sig(t), now })).toBe(
      false,
    );
  });
});
