import "server-only";
import {
  buildClaimable,
  buildCloseRun,
  buildFundRun,
  buildOpenRun,
  checkRule,
  checkTreasuryProof,
  fromStroops,
  horizon,
  isAmount,
  mergeApprovals,
  type Signer,
  submit,
  sumAmounts,
  toStroops,
  transactionStatus,
  txHashHex,
  usdcBalance,
  waitForSequence,
} from "@podium/core";
import {
  checkOrderTransaction,
  GAIAN_QR_COUNTRIES,
  GaianError,
  isTerminal,
  quoteForBudget,
} from "@podium/gaian";
import { Keypair, StrKey, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { z } from "zod";
import { db } from "./db";
import { gaian } from "./gaian";
import { referenceRate } from "./reflector";
import { decrypt, encrypt, hashToken, newId, newToken, sameHash } from "./secrets";
import { serial } from "./serial";
import { ensureOperator, net, readTreasury } from "./stellar";

export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface Org {
  id: string;
  name: string;
  treasury: string;
  threshold: number;
  is_demo: boolean;
  gaian_user_id: string | null;
  created_at: string;
}
export interface SignerRow {
  public_key: string;
  weight: number;
  role: string;
  name: string;
}
export interface Run {
  id: string;
  org_id: string;
  number: number;
  title: string;
  status: "awaiting" | "funding" | "funded" | "closed" | "expired";
  total: string;
  payout_public: string;
  fund_xdr: string;
  expires_at: string;
  claim_deadline: string;
  open_tx: string | null;
  fund_tx: string | null;
  close_tx: string | null;
  created_at: string;
}
export type LineStatus =
  | "waiting"
  | "confirmed"
  | "wallet"
  | "paying"
  | "processing"
  | "paid"
  | "claimable"
  | "failed"
  | "returned";
export interface Line {
  id: string;
  run_id: string;
  position: number;
  name: string;
  team: string | null;
  amount: string;
  status: LineStatus;
  country: string | null;
  qr_string: string | null;
  bank_name: string | null;
  holder: string | null;
  account_hint: string | null;
  fiat_amount: string | null;
  fiat_currency: string | null;
  settlement_amount: string | null;
  ref_rate: string | null;
  ref_at: string | null;
  gaian_order_id: string | null;
  gaian_status: string | null;
  stellar_tx: string | null;
  wallet: string | null;
  claimable_id: string | null;
  pending_until: string | null;
  error: string | null;
  updated_at: string;
}
export interface Approval {
  signer: string;
  signed_xdr: string | null;
  created_at: string;
}
export interface LedgerEvent {
  id: string;
  run_id: string | null;
  line_id: string | null;
  kind: string;
  detail: Record<string, unknown>;
  tx_hash: string | null;
  created_at: string;
  run_number?: number | null;
  line_name?: string | null;
}

async function log(
  orgId: string,
  kind: string,
  o: { runId?: string; lineId?: string; detail?: Record<string, unknown>; tx?: string | null } = {},
) {
  await (await db()).query(
    "insert into events (org_id, run_id, line_id, kind, detail, tx_hash) values ($1,$2,$3,$4,$5,$6)",
    [orgId, o.runId ?? null, o.lineId ?? null, kind, JSON.stringify(o.detail ?? {}), o.tx ?? null],
  );
}

/* ---------- Organisations ---------- */

const orgInput = z.object({
  name: z.string().trim().min(2).max(80),
  treasury: z.string().refine((s) => StrKey.isValidEd25519PublicKey(s), "Not a Stellar account"),
  threshold: z.number().int().min(1).max(255),
  signers: z
    .array(
      z.object({
        publicKey: z
          .string()
          .refine((s) => StrKey.isValidEd25519PublicKey(s), "Not a Stellar public key"),
        weight: z.number().int().min(1).max(255),
        role: z.string().trim().min(1).max(40),
        name: z.string().trim().max(60).optional(),
      }),
    )
    .min(2)
    .max(20),
  /** The treasury key's signature over registrationMessage(treasury, name), base64. */
  proof: z.string().max(200).optional(),
});
export type OrgInput = z.infer<typeof orgInput>;
export { registrationMessage } from "@podium/core";

/**
 * Register an organisation for a treasury that already exists on chain.
 * Podium trusts nothing the browser says about the treasury: the caller must
 * prove they created it (a signature by its master key), the master key must
 * be off on chain, and the signers and threshold must match the ledger.
 */
export async function createOrg(raw: unknown, opts: { isDemo?: boolean } = {}) {
  const input = orgInput.parse(raw);
  const rule = {
    signers: input.signers.map((s) => ({ publicKey: s.publicKey, weight: s.weight })),
    threshold: input.threshold,
  };
  const check = checkRule(rule);
  if (!check.ok) throw new UserError(check.errors.join("; "));
  if (!input.proof || !checkTreasuryProof(input.treasury, input.name, input.proof))
    throw new UserError(
      "Podium could not confirm you set up this treasury: registration must be signed with the key that created it",
      403,
    );
  const chain = await readTreasury(input.treasury);
  if (!chain.exists) throw new UserError("The treasury account does not exist on testnet");
  if (chain.masterWeight !== 0) throw new UserError("The treasury's master key is still on");
  if (chain.medThreshold !== input.threshold)
    throw new UserError("The threshold on chain differs from the one given");
  const onChain = new Map(chain.signers.map((s) => [s.key, s.weight]));
  if (
    onChain.size !== input.signers.length ||
    input.signers.some((s) => onChain.get(s.publicKey) !== s.weight)
  )
    throw new UserError("The signers on chain differ from the ones given");
  const d = await db();
  if ((await d.query("select 1 from orgs where treasury=$1", [input.treasury])).length)
    throw new UserError("This treasury is already registered", 409);
  const id = newId("org");
  const adminToken = newToken();
  await d.query(
    "insert into orgs (id, name, treasury, threshold, admin_token_hash, is_demo) values ($1,$2,$3,$4,$5,$6)",
    [id, input.name, input.treasury, input.threshold, hashToken(adminToken), opts.isDemo ?? false],
  );
  for (const s of input.signers)
    await d.query(
      "insert into signers (org_id, public_key, weight, role, name, position) values ($1,$2,$3,$4,$5,$6)",
      [id, s.publicKey, s.weight, s.role, s.name ?? "", input.signers.indexOf(s)],
    );
  await log(id, "org.created", {
    detail: { name: input.name, treasury: input.treasury, threshold: input.threshold },
  });
  return { id, adminToken };
}

export async function getOrg(id: string): Promise<Org | null> {
  const [o] = await (await db()).query<Org>(
    "select id, name, treasury, threshold, is_demo, gaian_user_id, created_at from orgs where id=$1",
    [id],
  );
  return o ?? null;
}

export async function isOrgAdmin(id: string, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [o] = await (await db()).query<{ admin_token_hash: string }>(
    "select admin_token_hash from orgs where id=$1",
    [id],
  );
  return !!o && sameHash(o.admin_token_hash, hashToken(token));
}

export async function getSigners(orgId: string): Promise<SignerRow[]> {
  return (await db()).query<SignerRow>(
    "select public_key, weight, role, name from signers where org_id=$1 order by position",
    [orgId],
  );
}

/** Bank payouts need a Gaian key on this server and the organisation connected as a payer. */
export function bankReady(org: Pick<Org, "gaian_user_id">): boolean {
  return gaian() !== null && !!org.gaian_user_id;
}

export async function setGaianUser(orgId: string, userId: string) {
  await (await db()).query("update orgs set gaian_user_id=$2 where id=$1", [orgId, userId]);
  await log(orgId, "org.gaian_connected", { detail: { userId } });
}

/* ---------- Runs ---------- */

const runInput = z.object({
  title: z.string().trim().min(2).max(80),
  approvalHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14)
    .default(72),
  claimDays: z.number().int().min(1).max(90).default(30),
  lines: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        team: z.string().trim().max(80).optional(),
        amount: z
          .string()
          .refine((a) => isAmount(a) && toStroops(a) >= toStroops("1"), "Amounts start at 1 USDC"),
      }),
    )
    .min(1)
    .max(50),
});
export type RunInput = z.infer<typeof runInput>;

export async function createRun(orgId: string, raw: unknown) {
  const input = runInput.parse(raw);
  const org = await getOrg(orgId);
  if (!org) throw new UserError("Organisation not found", 404);
  const total = sumAmounts(input.lines.map((l) => l.amount));
  const op = await ensureOperator();
  const payout = Keypair.random();
  // The operator opens every run account: one at a time, or the sequence numbers collide.
  const opened = await serial("operator", async () => {
    const open = buildOpenRun(await horizon(net).loadAccount(op.publicKey()), {
      net,
      payout: payout.publicKey(),
    });
    open.sign(op, payout);
    return submit(net, open);
  });
  if (!opened.ok) throw new UserError(`Could not open the payout account: ${opened.message}`, 502);
  const expiresAt = Math.floor(Date.now() / 1000) + input.approvalHours * 3600;
  const d = await db();
  const [{ n }] = (await d.query<{ n: number }>(
    "select coalesce(max(number),0)+1 as n from runs where org_id=$1",
    [orgId],
  )) as [{ n: number }];
  const fund = buildFundRun(await horizon(net).loadAccount(payout.publicKey()), {
    net,
    treasury: org.treasury,
    total,
    expiresAt,
    memo: `podium run ${n}`,
  });
  const id = newId("run");
  await d.query(
    `insert into runs (id, org_id, number, title, status, total, payout_public, payout_secret_enc, fund_xdr, expires_at, claim_deadline, open_tx)
     values ($1,$2,$3,$4,'awaiting',$5,$6,$7,$8, to_timestamp($9), now() + make_interval(days => $10), $11)`,
    [
      id,
      orgId,
      n,
      input.title,
      total,
      payout.publicKey(),
      encrypt(payout.secret()),
      fund.toXDR(),
      expiresAt,
      input.claimDays,
      opened.hash,
    ],
  );
  for (const [i, l] of input.lines.entries()) {
    const token = newToken();
    await d.query(
      `insert into lines (id, run_id, position, name, team, amount, claim_token_hash, claim_token_enc, status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,'waiting')`,
      [
        newId("ln"),
        id,
        i + 1,
        l.name,
        l.team || null,
        fromStroops(toStroops(l.amount)),
        hashToken(token),
        encrypt(token),
      ],
    );
  }
  await log(orgId, "run.created", {
    runId: id,
    detail: { number: n, title: input.title, total },
    tx: opened.hash,
  });
  return { id };
}

export async function listRuns(orgId: string): Promise<(Run & { lines: number; sent: number })[]> {
  await expireRuns();
  return (await db()).query(
    `select r.*,
       (select count(*) from lines l where l.run_id=r.id)::int as lines,
       (select count(*) from lines l where l.run_id=r.id and l.status in ('paid','claimable'))::int as sent
     from runs r where r.org_id=$1 order by r.number desc`,
    [orgId],
  );
}

export async function getRun(id: string): Promise<Run | null> {
  await expireRuns();
  const [r] = await (await db()).query<Run>("select * from runs where id=$1", [id]);
  return r ?? null;
}

export async function getLines(runId: string): Promise<Line[]> {
  return (await db()).query<Line>("select * from lines where run_id=$1 order by position", [runId]);
}

export async function claimLinks(runId: string): Promise<{ lineId: string; token: string }[]> {
  const rows = await (await db()).query<{ id: string; claim_token_enc: string }>(
    "select id, claim_token_enc from lines where run_id=$1 order by position",
    [runId],
  );
  return rows.map((r) => ({ lineId: r.id, token: decrypt(r.claim_token_enc) }));
}

export async function getApprovals(runId: string): Promise<Approval[]> {
  return (await db()).query<Approval>(
    "select signer, signed_xdr, created_at from approvals where run_id=$1 order by created_at",
    [runId],
  );
}

async function expireRuns() {
  await (await db()).query(
    "update runs set status='expired' where status='awaiting' and expires_at < now()",
  );
}

function signersOf(rows: SignerRow[]): Signer[] {
  return rows.map((s) => ({ publicKey: s.public_key, weight: s.weight, role: s.role }));
}

/**
 * Add an approver's signed envelope (from a SEP-7 callback, Freighter or
 * the demo). Only valid signatures from the treasury's signers on the
 * exact approval transaction count. When the weight reaches the threshold
 * (checked again against the ledger), the funding is submitted.
 */
export async function addApproval(runId: string, signedXdr: string) {
  const run = await getRun(runId);
  if (!run) throw new UserError("Run not found", 404);
  if (run.status !== "awaiting")
    throw new UserError(`This run is ${run.status}; nothing to sign`, 409);
  const org = (await getOrg(run.org_id)) as Org;
  const signers = signersOf(await getSigners(org.id));
  let merged: ReturnType<typeof mergeApprovals>;
  try {
    merged = mergeApprovals(run.fund_xdr, [signedXdr], signers, net.passphrase);
  } catch (e) {
    throw new UserError(e instanceof Error ? e.message : "Invalid envelope");
  }
  if (merged.check.signedBy.length === 0)
    throw new UserError("No valid signature from a treasury signer");
  const d = await db();
  for (const key of merged.check.signedBy) {
    const added = await d.query(
      "insert into approvals (run_id, signer, signed_xdr) values ($1,$2,$3) on conflict (run_id, signer) do nothing returning signer",
      [runId, key, signedXdr],
    );
    if (!added.length) continue;
    await log(org.id, "run.signed", {
      runId,
      detail: { signer: key, role: signers.find((s) => s.publicKey === key)?.role },
    });
  }
  return maybeFund(runId);
}

export async function signatureWeight(runId: string) {
  const run = (await getRun(runId)) as Run;
  const signers = signersOf(await getSigners(run.org_id));
  const approvals = (await getApprovals(runId)).filter((a) => a.signed_xdr);
  if (!approvals.length) return { weight: 0, signedBy: [] as string[] };
  const m = mergeApprovals(
    run.fund_xdr,
    approvals.map((a) => a.signed_xdr as string),
    signers,
    net.passphrase,
  );
  return { weight: m.check.weight, signedBy: m.check.signedBy };
}

/**
 * Finish a funding that a stopped process left half done: the run says
 * "funding" but nothing is recording it. Submitting the same transaction
 * again is safe: if it already landed, the ledger says so and the run is
 * marked funded; otherwise this is the submit that was lost.
 */
export async function resumeFunding(runId: string) {
  const [stale] = await (await db()).query(
    `select 1 from runs r where id=$1 and status='funding'
       and (select max(created_at) from approvals a where a.run_id = r.id) < now() - interval '90 seconds'`,
    [runId],
  );
  if (stale) await maybeFund(runId, { resume: true });
}

async function maybeFund(runId: string, { resume = false } = {}) {
  const run = (await getRun(runId)) as Run;
  const org = (await getOrg(run.org_id)) as Org;
  const signers = signersOf(await getSigners(org.id));
  const approvals = (await getApprovals(runId)).filter((a) => a.signed_xdr);
  const merged = mergeApprovals(
    run.fund_xdr,
    approvals.map((a) => a.signed_xdr as string),
    signers,
    net.passphrase,
  );
  // The ledger decides: re-read the treasury's signers and threshold now.
  const chain = await readTreasury(org.treasury);
  const chainWeights = new Map(chain.signers.map((s) => [s.key, s.weight]));
  const weightNow = merged.check.signedBy.reduce((a, k) => a + (chainWeights.get(k) ?? 0), 0);
  if (weightNow < chain.medThreshold || chain.masterWeight !== 0)
    return { funded: false, weight: merged.check.weight, threshold: org.threshold };
  const d = await db();
  const locked = resume
    ? [run]
    : await d.query(
        "update runs set status='funding' where id=$1 and status='awaiting' returning id",
        [runId],
      );
  if (!locked.length)
    return { funded: false, weight: merged.check.weight, threshold: org.threshold };
  const payout = Keypair.fromSecret(decrypt((await payoutSecret(runId)) as string));
  merged.tx.sign(payout);
  const res = await submit(net, merged.tx);
  if (res.ok) await waitForSequence(net, payout.publicKey(), merged.tx.sequence);
  if (!res.ok) {
    await d.query("update runs set status=$2 where id=$1 and status='funding'", [
      runId,
      res.message === "tx_too_late" ? "expired" : "awaiting",
    ]);
    await log(org.id, "run.fund_failed", { runId, detail: { codes: res.codes } });
    throw new UserError(`The network refused the funding: ${res.message}`, 502);
  }
  const marked = await d.query(
    "update runs set status='funded', fund_tx=$2 where id=$1 and status='funding' returning id",
    [runId, res.hash],
  );
  if (!marked.length) {
    // Another process recorded this funding first.
    return { funded: true, weight: merged.check.weight, threshold: org.threshold, tx: res.hash };
  }
  await log(org.id, "run.funded", {
    runId,
    detail: { total: run.total, signedBy: merged.check.signedBy },
    tx: res.hash,
  });
  return { funded: true, weight: merged.check.weight, threshold: org.threshold, tx: res.hash };
}

async function payoutSecret(runId: string) {
  const [r] = await (await db()).query<{ payout_secret_enc: string }>(
    "select payout_secret_enc from runs where id=$1",
    [runId],
  );
  return r?.payout_secret_enc;
}

/** Pay every line that is ready. Safe to call repeatedly: each line is locked before paying. */
export async function payReadyLines(runId: string) {
  const lines = await getLines(runId);
  const results = [];
  for (const l of lines) {
    if (l.status === "confirmed" || l.status === "wallet") results.push(await payLine(l.id));
  }
  return results;
}

/* ---------- Claims ---------- */

export interface Claim {
  line: Line;
  run: Run;
  org: Org;
  team: Line[];
}

export async function getClaim(token: string): Promise<Claim | null> {
  const d = await db();
  const [line] = await d.query<Line>("select * from lines where claim_token_hash=$1", [
    hashToken(token),
  ]);
  if (!line) return null;
  const run = (await getRun(line.run_id)) as Run;
  const org = (await getOrg(run.org_id)) as Org;
  const team = line.team
    ? await d.query<Line>("select * from lines where run_id=$1 and team=$2 order by position", [
        run.id,
        line.team,
      ])
    : [];
  return { line, run, org, team };
}

function assertOpen(claim: Claim) {
  if (claim.run.status !== "awaiting" && claim.run.status !== "funded")
    throw new UserError(`This run is ${claim.run.status}; its claim links no longer work`, 409);
}

const EDITABLE: LineStatus[] = ["waiting", "confirmed", "wallet", "failed"];

/** Read a bank QR with Gaian and show who it pays. Nothing is saved until the recipient confirms. */
export async function previewQr(token: string, qrString: string) {
  const claim = await getClaim(token);
  if (!claim) throw new UserError("Claim link not found", 404);
  assertOpen(claim);
  if (!EDITABLE.includes(claim.line.status))
    throw new UserError("This payout is already on its way", 409);
  const g = gaian();
  if (!g || !bankReady(claim.org))
    throw new UserError(
      "Bank payouts are not available for this organisation yet; claim with a Stellar wallet instead",
      503,
    );
  const qr = qrString.trim();
  if (qr.length < 20 || qr.length > 600)
    throw new UserError("That does not look like a payment QR");
  try {
    const info = await g.parseQr(qr);
    if (!info.isValid) throw new UserError("Gaian could not read this QR");
    if (!(GAIAN_QR_COUNTRIES as readonly string[]).includes(info.country))
      throw new UserError(
        `Bank payouts to ${info.country} are not available; claim with a Stellar wallet instead`,
      );
    // A QR with a fixed amount must fit this line: say so now, not after funding.
    if (info.amount && claim.org.gaian_user_id) {
      const q = await g
        .quote({
          qrString: qr,
          amount: info.amount,
          userId: claim.org.gaian_user_id,
          fromAddress: claim.run.payout_public,
          country: info.country,
        })
        .catch(() => null); // the payout re-quotes and checks again
      if (q && toStroops(q.settlementAmount) > toStroops(claim.line.amount)) {
        const asked = [info.amount, info.currency].filter(Boolean).join(" ");
        throw new UserError(
          `This QR asks for ${asked} (about ${usdText(q.settlementAmount)} USDC), more than your ${usdText(claim.line.amount)} USDC. Use a QR without a fixed amount, or ask the organiser.`,
        );
      }
    }
    return {
      country: info.country,
      provider: info.qrProvider,
      // Gaian names no bank for some schemes (a Pix QR has only a key); the
      // scheme's name stands in, and marks the line as a bank payout.
      bankName: info.bankName || info.bankBin || qrSchemeName(info.qrProvider),
      holder: info.beneficiaryName,
      accountHint: maskAccount(info.accountNumber),
      qrAmount: info.amount ?? null,
      currency: info.currency ?? null,
    };
  } catch (e) {
    if (e instanceof GaianError)
      throw new UserError(
        e.code === "QR_INVALID" ? "Gaian could not read this QR" : e.message,
        400,
      );
    throw e;
  }
}

const QR_SCHEMES: Record<string, string> = {
  vietqr: "VietQR",
  pix: "Pix",
  qrph: "QR Ph",
  promptpay: "PromptPay",
  qris: "QRIS",
};

function qrSchemeName(provider: string | null | undefined) {
  return (provider && QR_SCHEMES[provider.toLowerCase()]) || provider || "Bank QR";
}

function usdText(amount: string) {
  return Number(amount).toFixed(2);
}

function maskAccount(acc: string) {
  return acc.length <= 4 ? acc : `••${acc.slice(-4)}`;
}

export async function confirmQr(token: string, qrString: string) {
  const preview = await previewQr(token, qrString);
  const claim = (await getClaim(token)) as Claim;
  const d = await db();
  const updated = await d.query(
    `update lines set status='confirmed', qr_string=$2, country=$3, bank_name=$4, holder=$5, account_hint=$6, wallet=null, error=null,
       fiat_amount=$8, fiat_currency=$9, updated_at=now()
     where id=$1 and status = any($7) returning id`,
    [
      claim.line.id,
      qrString.trim(),
      preview.country,
      preview.bankName,
      preview.holder,
      preview.accountHint,
      EDITABLE,
      preview.qrAmount,
      preview.qrAmount ? preview.currency : null,
    ],
  );
  if (!updated.length) throw new UserError("This payout is already on its way", 409);
  await log(claim.org.id, "line.confirmed", {
    runId: claim.run.id,
    lineId: claim.line.id,
    detail: { via: "bank", country: preview.country, bank: preview.bankName },
  });
  if (claim.run.status === "funded") await payLine(claim.line.id);
  return preview;
}

export async function claimToWallet(token: string, address: string) {
  const claim = await getClaim(token);
  if (!claim) throw new UserError("Claim link not found", 404);
  assertOpen(claim);
  if (!StrKey.isValidEd25519PublicKey(address))
    throw new UserError(
      "That address does not check out. Copy it again from your wallet: it starts with G and has 56 characters.",
    );
  const d = await db();
  const updated = await d.query(
    `update lines set status='wallet', wallet=$2, qr_string=null, country=null, bank_name=null, holder=null, account_hint=null, error=null, updated_at=now()
     where id=$1 and status = any($3) returning id`,
    [claim.line.id, address, EDITABLE],
  );
  if (!updated.length) throw new UserError("This payout is already on its way", 409);
  await log(claim.org.id, "line.confirmed", {
    runId: claim.run.id,
    lineId: claim.line.id,
    detail: { via: "wallet" },
  });
  if (claim.run.status === "funded") await payLine(claim.line.id);
}

/* ---------- Paying ---------- */

/** The network gave no answer: the payment may still land, so it must not be retried yet. */
class Unsettled extends Error {}

/**
 * Submit a line's payment, recording the transaction first. If the process
 * stops after the submit, resumeLines finds the record and asks the ledger,
 * instead of paying a second time.
 */
async function sendTracked(line: Line, tx: Transaction, extra: Partial<Line> = {}) {
  const maxTime = Number(tx.timeBounds?.maxTime ?? 0);
  await setLine(line.id, {
    stellar_tx: txHashHex(tx),
    pending_until: maxTime ? new Date(maxTime * 1000).toISOString() : null,
    ...extra,
  });
  const res = await submit(net, tx);
  if (!res.ok && !Object.keys(res.codes).length)
    throw new Unsettled(`No answer from the network yet (${res.message}); checking again shortly`);
  if (!res.ok)
    await setLine(line.id, { stellar_tx: null, pending_until: null, claimable_id: null });
  return res;
}

async function lockLine(id: string, from: LineStatus[]): Promise<Line | null> {
  const [l] = await (await db()).query<Line>(
    "update lines set status='paying', updated_at=now() where id=$1 and status = any($2) returning *",
    [id, from],
  );
  return l ?? null;
}

async function setLine(id: string, fields: Partial<Line>) {
  const keys = Object.keys(fields);
  const sets = keys.map((k, i) => `${k}=$${i + 2}`).join(", ");
  await (await db()).query(`update lines set ${sets}, updated_at=now() where id=$1`, [
    id,
    ...keys.map((k) => fields[k as keyof Line]),
  ]);
}

export async function payLine(lineId: string) {
  const d = await db();
  const [pre] = await d.query<Line & { run_status: string }>(
    "select l.*, r.status as run_status from lines l join runs r on r.id=l.run_id where l.id=$1",
    [lineId],
  );
  if (pre?.run_status !== "funded") return { lineId, status: pre?.status ?? "missing" };
  // Payments from one run account go out one at a time (see serial.ts); the line is
  // locked inside the queue so a queued payout cannot be reset and paid twice.
  return serial(`payout:${pre.run_id}`, () => payLockedLine(lineId));
}

async function payLockedLine(lineId: string) {
  const d = await db();
  // Either ready state: the recipient may have switched between bank and wallet while queued.
  const line = await lockLine(lineId, ["confirmed", "wallet"]);
  if (!line) {
    const [now] = await d.query<Line>("select status from lines where id=$1", [lineId]);
    return { lineId, status: now?.status ?? "missing" };
  }
  const run = (await getRun(line.run_id)) as Run;
  const org = (await getOrg(run.org_id)) as Org;
  const payout = Keypair.fromSecret(decrypt((await payoutSecret(run.id)) as string));
  try {
    if (line.wallet) return await payClaimable(line, run, org, payout);
    return await payBank(line, run, org, payout);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof Unsettled) {
      // Stays "paying": resumeLines settles it from the ledger.
      await setLine(line.id, { error: message.slice(0, 300) });
      return { lineId, status: "paying", error: message };
    }
    const [now] = await d.query<Line>("select * from lines where id=$1", [line.id]);
    if (now?.stellar_tx && now.gaian_order_id) {
      // The USDC already reached Gaian: keep the line open and verify again later.
      await setLine(line.id, { status: "processing", error: message.slice(0, 300) });
      await log(org.id, "line.verify_pending", {
        runId: run.id,
        lineId: line.id,
        detail: { error: message.slice(0, 300) },
      });
      return { lineId, status: "processing", error: message };
    }
    await setLine(line.id, { status: "failed", error: message.slice(0, 300) });
    await log(org.id, "line.failed", {
      runId: run.id,
      lineId: line.id,
      detail: { error: message.slice(0, 300) },
    });
    return { lineId, status: "failed", error: message };
  }
}

async function payClaimable(line: Line, run: Run, org: Org, payout: Keypair) {
  const op = await ensureOperator();
  const build = async () => {
    const t = buildClaimable(await horizon(net).loadAccount(payout.publicKey()), {
      net,
      operator: op.publicKey(),
      treasury: org.treasury,
      recipient: line.wallet as string,
      amount: line.amount,
      deadline: Math.floor(new Date(run.claim_deadline).getTime() / 1000),
    });
    t.sign(payout, op);
    return t;
  };
  let tx = await build();
  let res = await sendTracked(line, tx, { claimable_id: tx.getClaimableBalanceId(1) });
  // A stale sequence read is never applied on chain, so building again is safe.
  for (let i = 0; i < 2 && !res.ok && res.codes.transaction === "tx_bad_seq"; i++) {
    await waitForSequence(net, payout.publicKey(), tx.sequence);
    tx = await build();
    res = await sendTracked(line, tx, { claimable_id: tx.getClaimableBalanceId(1) });
  }
  if (!res.ok) throw new Error(`Claimable balance refused: ${res.message}`);
  await waitForSequence(net, payout.publicKey(), tx.sequence);
  const cbId = tx.getClaimableBalanceId(1);
  await setLine(line.id, { status: "claimable", stellar_tx: res.hash, claimable_id: cbId });
  await log(org.id, "line.claimable", {
    runId: run.id,
    lineId: line.id,
    detail: { amount: line.amount, claimableId: cbId },
    tx: res.hash,
  });
  return { lineId: line.id, status: "claimable", tx: res.hash };
}

async function payBank(line: Line, run: Run, org: Org, payout: Keypair) {
  const g = gaian();
  if (!g) throw new Error("Gaian is not configured");
  if (!org.gaian_user_id) throw new Error("The organisation has not connected Gaian yet");
  try {
    await g.linkWallet(org.gaian_user_id, payout.publicKey());
  } catch (e) {
    if (!(e instanceof GaianError && e.status === 409)) throw e;
  }
  const quote = await quoteForBudget(g, {
    qrString: line.qr_string as string,
    budget: line.amount,
    userId: org.gaian_user_id,
    fromAddress: payout.publicKey(),
    country: line.country ?? undefined,
    // A QR with a fixed amount (e.g. a Pix charge) is paid exactly; others are fitted to the budget.
    qrAmount: line.fiat_amount ? Number(line.fiat_amount) : undefined,
  });
  // The market reference for the rate receipt; missing or slow is fine, the payout goes on.
  const reference = referenceRate(quote.fiatCurrency);
  const order = await g.placeOrder(quote.quoteId, { sandboxOutcome: demoOutcome(line) });
  const tx = checkOrderTransaction(order.encodedTransaction, {
    passphrase: net.passphrase,
    payout: payout.publicKey(),
    depositAddress: order.depositAddress,
    memo: order.memo ?? "",
    usdc: net.usdc,
    amount: order.settlementAmount,
    budget: line.amount,
  });
  tx.sign(payout);
  await setLine(line.id, {
    gaian_status: null,
    gaian_order_id: order.orderId,
    fiat_amount: String(quote.fiatAmount),
    fiat_currency: quote.fiatCurrency,
    settlement_amount: order.settlementAmount,
  });
  const ref = await reference;
  if (ref) await setLine(line.id, { ref_rate: String(ref.rate), ref_at: ref.at.toISOString() });
  const res = await sendTracked(line, tx);
  if (!res.ok) throw new Error(`Payment to Gaian refused by the network: ${res.message}`);
  await waitForSequence(net, payout.publicKey(), tx.sequence);
  await setLine(line.id, { status: "processing", stellar_tx: res.hash });
  const verified = await g.verifyOrder(order.orderId, res.hash);
  await setLine(line.id, { gaian_status: verified.statusLabel });
  await log(org.id, "line.sent", {
    runId: run.id,
    lineId: line.id,
    detail: {
      orderId: order.orderId,
      usdc: order.settlementAmount,
      fiat: quote.fiatAmount,
      currency: quote.fiatCurrency,
      rate: quote.exchangeRate,
      fee: quote.protocolFeeUsd,
      verify: verified.statusLabel,
    },
    tx: res.hash,
  });
  return refreshLine(line.id);
}

/**
 * Settle lines a stopped process left in "paying", from the ledger: a
 * payment that landed is recorded; one that never left, or can no longer
 * land, goes back to be paid again. Anything uncertain waits.
 */
export async function resumeLines(runId: string) {
  const d = await db();
  const stuck = await d.query<Line>(
    "select * from lines where run_id=$1 and status='paying' and updated_at < now() - interval '2 minutes'",
    [runId],
  );
  const run = (await getRun(runId)) as Run;
  for (const l of stuck) {
    const back: LineStatus = l.wallet ? "wallet" : "confirmed";
    if (!l.stellar_tx) {
      await d.query(
        "update lines set status=$2, gaian_order_id=null, error=null, updated_at=now() where id=$1 and status='paying'",
        [l.id, back],
      );
      continue;
    }
    const st = await transactionStatus(net, l.stellar_tx);
    if (st === "success") {
      const done = await d.query(
        "update lines set status=$2, error=null, updated_at=now() where id=$1 and status='paying' returning id",
        [l.id, l.wallet ? "claimable" : "processing"],
      );
      if (done.length && l.wallet)
        await log(run.org_id, "line.claimable", {
          runId,
          lineId: l.id,
          detail: { amount: l.amount, claimableId: l.claimable_id, recovered: true },
          tx: l.stellar_tx,
        });
      if (done.length && !l.wallet) await refreshLine(l.id);
      continue;
    }
    const expired = !l.pending_until || Date.now() > new Date(l.pending_until).getTime() + 60_000;
    if (st === "failed" || expired)
      await d.query(
        `update lines set status=$2, stellar_tx=null, claimable_id=null, pending_until=null, gaian_order_id=null,
           error=null, updated_at=now() where id=$1 and status='paying'`,
        [l.id, back],
      );
  }
}

/** Demo only: lines named with "(simulate fail)" ask Gaian's sandbox to fail the payout. */
function demoOutcome(line: Line) {
  return gaian()?.isSandbox && /\(simulate fail\)/i.test(line.name) ? ("fail" as const) : undefined;
}

export async function refreshLine(lineId: string) {
  const [line] = await (await db()).query<Line>("select * from lines where id=$1", [lineId]);
  if (!line?.gaian_order_id || line.status !== "processing")
    return { lineId, status: line?.status };
  const g = gaian();
  if (!g) return { lineId, status: line.status };
  if (!line.gaian_status && line.stellar_tx) {
    try {
      const v = await g.verifyOrder(line.gaian_order_id, line.stellar_tx);
      await setLine(line.id, { gaian_status: v.statusLabel, error: null });
    } catch {
      // Gaian may already know the payment; the status call below decides.
    }
  }
  const st = await g.orderStatus(line.gaian_order_id);
  const run = (await getRun(line.run_id)) as Run;
  if (!isTerminal(st.status)) {
    await setLine(line.id, { gaian_status: st.statusLabel });
    return { lineId, status: "processing" };
  }
  const status: LineStatus = st.statusLabel === "completed" ? "paid" : "failed";
  await setLine(line.id, {
    status,
    gaian_status: st.statusLabel,
    error: status === "failed" ? `Gaian order ${st.statusLabel}` : null,
  });
  await log(run.org_id, status === "paid" ? "line.paid" : "line.failed", {
    runId: run.id,
    lineId: line.id,
    detail: {
      orderId: line.gaian_order_id,
      gaian: st.statusLabel,
      fiat: line.fiat_amount,
      currency: line.fiat_currency,
    },
  });
  return { lineId, status };
}

export async function refreshRun(runId: string) {
  for (const l of await getLines(runId)) if (l.status === "processing") await refreshLine(l.id);
}

/**
 * Let a failed line be tried again. A bank payout whose USDC already
 * reached Gaian is not retried here: Gaian's sandbox refunds or settles
 * it, and the organiser sees the order in the ledger.
 */
export async function retryLine(lineId: string) {
  const [l] = await (await db()).query<Line>("select * from lines where id=$1", [lineId]);
  if (l?.status !== "failed") throw new UserError("Only failed payouts can be retried", 409);
  if (l.stellar_tx)
    throw new UserError(
      "USDC already went to Gaian for this line; check the order before paying again",
      409,
    );
  await setLine(lineId, { status: l.wallet ? "wallet" : "confirmed", error: null });
  return payLine(lineId);
}

/* ---------- Closing ---------- */

export function closeRun(runId: string) {
  // Closing sends from the run account too, so it waits for payouts in flight.
  return serial(`payout:${runId}`, () => closeRunNow(runId));
}

async function closeRunNow(runId: string) {
  const run = await getRun(runId);
  if (!run) throw new UserError("Run not found", 404);
  if (run.status !== "funded") throw new UserError(`A ${run.status} run cannot be closed`, 409);
  const lines = await getLines(runId);
  if (lines.some((l) => l.status === "paying" || l.status === "processing"))
    throw new UserError("Some payouts are still in progress", 409);
  const org = (await getOrg(run.org_id)) as Org;
  const op = await ensureOperator();
  const payout = Keypair.fromSecret(decrypt((await payoutSecret(runId)) as string));
  const left = await usdcBalance(net, payout.publicKey());
  const tx = buildCloseRun(await horizon(net).loadAccount(payout.publicKey()), {
    net,
    treasury: org.treasury,
    operator: op.publicKey(),
    usdcLeft: left,
  });
  tx.sign(payout);
  const res = await submit(net, tx);
  if (!res.ok) throw new UserError(`The network refused closing: ${res.message}`, 502);
  const d = await db();
  await d.query("update runs set status='closed', close_tx=$2 where id=$1", [runId, res.hash]);
  await d.query(
    "update lines set status='returned', updated_at=now() where run_id=$1 and status in ('waiting','confirmed','wallet','failed')",
    [runId],
  );
  await log(org.id, "run.closed", { runId, detail: { returned: left }, tx: res.hash });
  return { tx: res.hash, returned: left };
}

/* ---------- Ledger ---------- */

export async function ledger(orgId: string, limit = 200): Promise<LedgerEvent[]> {
  return (await db()).query<LedgerEvent>(
    `select e.id, e.run_id, e.line_id, e.kind, e.detail, e.tx_hash, e.created_at,
            r.number as run_number, l.name as line_name
       from events e
       left join runs r on r.id = e.run_id
       left join lines l on l.id = e.line_id
      where e.org_id=$1 order by e.id desc limit $2`,
    [orgId, limit],
  );
}

export function parseEnvelope(xdr: string) {
  return TransactionBuilder.fromXDR(xdr, net.passphrase);
}
