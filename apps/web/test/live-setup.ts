/** Shared set-up for the app's live testnet tests. */
import { randomBytes } from "node:crypto";
import { buildTreasurySetup, friendbot, horizon, submit, TESTNET } from "@podium/core";
import { GaianClient } from "@podium/gaian";
import { Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { expect } from "vitest";
import {
  FAKE_KEY,
  FAKE_SECRET,
  type FakeGaian,
  startFakeGaian,
} from "../../../packages/gaian/test/fake-gaian";

export const net = TESTNET;

/** A Gaian stand-in whose deposit address can receive testnet USDC, and the app wired to it. */
export async function startApp(): Promise<{
  fake: FakeGaian;
  P: typeof import("../src/lib/podium");
}> {
  const deposit = Keypair.random();
  await friendbot(deposit.publicKey());
  const t = new TransactionBuilder(await horizon(net).loadAccount(deposit.publicKey()), {
    fee: "1000",
    networkPassphrase: net.passphrase,
  })
    .addOperation(Operation.changeTrust({ asset: net.usdc }))
    .setTimeout(60)
    .build();
  t.sign(deposit);
  expect((await submit(net, t)).ok).toBe(true);
  const fake = await startFakeGaian({
    passphrase: net.passphrase,
    usdc: net.usdc,
    deposit: deposit.publicKey(),
    loadSequence: async (a) => (await horizon(net).loadAccount(a)).sequenceNumber(),
  });
  Object.assign(process.env, {
    PGLITE_DIR: "memory://",
    OPERATOR_SECRET: Keypair.random().secret(),
    KEY_ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
    GAIAN_BASE_URL: fake.url,
    GAIAN_API_KEY: FAKE_KEY,
    GAIAN_API_SECRET: FAKE_SECRET,
  });
  const g = await import("../src/lib/gaian");
  g.setGaian(
    new GaianClient({ baseUrl: fake.url, apiKey: FAKE_KEY, secret: FAKE_SECRET, sandbox: true }),
  );
  return { fake, P: await import("../src/lib/podium") };
}

/** A funded 2-of-3 treasury holding test USDC bought on the testnet DEX. */
export async function makeTreasury(usdc = "60") {
  const [treasury, ceo, admin, fin] = Array.from({ length: 4 }, () => Keypair.random()) as [
    Keypair,
    Keypair,
    Keypair,
    Keypair,
  ];
  await friendbot(treasury.publicKey());
  const signers = [
    { publicKey: ceo.publicKey(), weight: 1, role: "CEO" },
    { publicKey: admin.publicKey(), weight: 1, role: "Admin" },
    { publicKey: fin.publicKey(), weight: 1, role: "Finance" },
  ];
  const setup = buildTreasurySetup(await horizon(net).loadAccount(treasury.publicKey()), {
    rule: { signers, threshold: 2 },
    net,
    buyTestUsdc: usdc,
  });
  setup.sign(treasury);
  expect((await submit(net, setup)).ok).toBe(true);
  return { treasury, ceo, admin, fin, signers };
}

export const sign = (xdr: string, kp: Keypair, passphrase = net.passphrase) => {
  const t = TransactionBuilder.fromXDR(xdr, passphrase);
  t.sign(kp);
  return t.toXDR();
};
