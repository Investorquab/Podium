/**
 * Live run against Gaian's sandbox and Stellar testnet. Needs a sandbox key:
 * GAIAN_API_KEY and GAIAN_API_SECRET in the environment, or in
 * ~/.podium/gaian.env (never in the repository). Run with
 * `pnpm --filter @podium/gaian test:live`.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { GAIAN_SANDBOX_URL, GaianClient } from "../src/client";
import { checkOrderTransaction, quoteForBudget } from "../src/payout";
import { isTerminal } from "../src/types";
import { VIETQR } from "./fake-gaian";

function loadEnv() {
  const f = join(homedir(), ".podium", "gaian.env");
  if (existsSync(f)) {
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !process.env[m[1] as string])
        process.env[m[1] as string] = (m[2] as string).replace(/^["']|["']$/g, "");
    }
  }
  return { key: process.env.GAIAN_API_KEY, secret: process.env.GAIAN_API_SECRET };
}

const { key, secret } = loadEnv();
const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const log = (...a: unknown[]) => console.log("[gaian-live]", ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!key || !secret)("Gaian sandbox", () => {
  it("pays a VietQR from a testnet account: KYC, quote, order, sign, verify, completed", async () => {
    const g = new GaianClient({
      baseUrl: GAIAN_SANDBOX_URL,
      apiKey: key as string,
      secret: secret as string,
    });
    const payer = Keypair.random();
    const fb = await fetch(`https://friendbot.stellar.org/?addr=${payer.publicKey()}`);
    expect(fb.ok).toBe(true);
    const acc = await horizon.loadAccount(payer.publicKey());
    const setup = new TransactionBuilder(acc, { fee: "1000", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.changeTrust({ asset: usdc }))
      .addOperation(
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: "1000",
          destination: payer.publicKey(),
          destAsset: usdc,
          destAmount: "30",
          path: [],
        }),
      )
      .setTimeout(120)
      .build();
    setup.sign(payer);
    await horizon.submitTransaction(setup);

    const { userId } = await g.createUser();
    log("user", userId);
    log("wallet", await g.linkWallet(userId, payer.publicKey()));
    log(
      "kyc",
      await g.submitKyc(userId, {
        email: `podium-test-${Date.now()}@example.com`,
        firstName: "Test",
        lastName: "Organiser",
        dateOfBirth: "1990-01-01",
        nationality: "SG",
        type: "PASSPORT",
        // Gaian blocks VN nationals paying in VN; passport numbers must be unique.
        nationalId: `P${Date.now().toString(36).toUpperCase()}`,
        expiryDate: "2030-01-01",
        addressLine1: "1 Test Street",
        city: "Singapore",
        countryOfResidence: "SG",
        occupation: "OCC3",
      }),
    );
    let vn = "";
    for (let i = 0; i < 20 && vn !== "APPROVED"; i++) {
      vn = (await g.markets(userId)).VN?.status ?? "";
      if (vn !== "APPROVED") await sleep(3000);
    }
    log("market VN", vn);
    expect(vn).toBe("APPROVED");

    const parsed = await g.parseQr(VIETQR);
    log("parsed", parsed);
    const q = await quoteForBudget(g, {
      qrString: VIETQR,
      budget: "10",
      userId,
      fromAddress: payer.publicKey(),
    });
    log(
      "quote",
      q.quoteId,
      q.fiatAmount,
      q.fiatCurrency,
      q.settlementAmount,
      "rate",
      q.exchangeRate,
      "fee",
      q.protocolFeeUsd,
    );
    const o = await g.placeOrder(q.quoteId);
    log("order", o.orderId, o.depositAddress, o.memo, o.settlementAmount, o.expiresAt);
    const tx = checkOrderTransaction(o.encodedTransaction, {
      passphrase: Networks.TESTNET,
      payout: payer.publicKey(),
      depositAddress: o.depositAddress,
      memo: o.memo ?? "",
      usdc,
      amount: o.settlementAmount,
      budget: "10",
    });
    tx.sign(payer);
    const sent = await horizon.submitTransaction(tx);
    log("stellar tx", sent.hash);
    log("verify", await g.verifyOrder(o.orderId, sent.hash));
    let st = await g.orderStatus(o.orderId);
    for (let i = 0; i < 20 && !isTerminal(st.status); i++) {
      await sleep(3000);
      st = await g.orderStatus(o.orderId);
    }
    log("status", st.status, st.statusLabel);
    expect(st.statusLabel).toBe("completed");
  });
});
