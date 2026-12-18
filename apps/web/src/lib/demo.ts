import { DEMO_JUDGE } from "@/i18n";
import "server-only";
import {
  buildTreasurySetup,
  friendbot,
  horizon,
  proveTreasury,
  submit,
  usdcBalance,
} from "@podium/core";
import { Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { db } from "./db";
import { requireEnv } from "./env";
import { gaian } from "./gaian";
import { connectGaianSandbox } from "./gaian-org";
import {
  addApproval,
  bankReady,
  claimLinks,
  claimToWallet,
  closeRun,
  confirmQr,
  createOrg,
  createRun,
  getOrg,
  getRun,
  type Org,
  payReadyLines,
  UserError,
} from "./podium";
import { net, refillXlm } from "./stellar";

const ROLES = [
  { role: "CEO", name: "Marta Ortiz" },
  { role: "Admin", name: "Jun Kaya" },
  { role: "Finance", name: "Sofía Rojas" },
];

/** Gaian's published sandbox QR strings. */
export const SANDBOX_QR = {
  VN: "00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B",
  BR: "00020126380014br.gov.bcb.pix0116test@example.com520400005303986540525.005802BR5913FULANO DE TAL6009SAO PAULO62070503***6304EC18",
};

function demoKeys(): Keypair[] {
  const parts = requireEnv("DEMO_SIGNER_SECRETS")
    .split(",")
    .map((s) => s.trim());
  if (parts.length !== 3) throw new Error("DEMO_SIGNER_SECRETS needs three testnet secret keys");
  return parts.map((s) => Keypair.fromSecret(s));
}

let creating: Promise<Org> | null = null;

/** The demo organisation; created once (with history) on first use. */
export function demoOrg(): Promise<Org> {
  if (!creating) {
    creating = findOrCreateDemoOrg().finally(() => {
      creating = null;
    });
  }
  return creating;
}

async function findOrCreateDemoOrg(): Promise<Org> {
  const [row] = await (await db()).query<{ id: string }>(
    "select id from orgs where is_demo order by created_at limit 1",
  );
  if (row) return connectDemoBank((await getOrg(row.id)) as Org);
  const keys = demoKeys();
  const setupKey = Keypair.random();
  await friendbot(setupKey.publicKey());
  const signers = keys.map((k, i) => ({ publicKey: k.publicKey(), weight: 1, ...ROLES[i] })) as {
    publicKey: string;
    weight: number;
    role: string;
    name: string;
  }[];
  const tx = buildTreasurySetup(await horizon(net).loadAccount(setupKey.publicKey()), {
    rule: { signers, threshold: 2 },
    net,
    buyTestUsdc: "200",
  });
  tx.sign(setupKey);
  const r = await submit(net, tx);
  if (!r.ok) throw new Error(`Demo treasury setup failed: ${r.message}`);
  const { id } = await createOrg(
    {
      name: "Build Your Bridge 2026 (demo)",
      treasury: setupKey.publicKey(),
      threshold: 2,
      signers,
      proof: proveTreasury(setupKey, "Build Your Bridge 2026 (demo)"),
    },
    { isDemo: true },
  );
  const org = await connectDemoBank((await getOrg(id)) as Org);
  await seedHistory(org);
  return org;
}

let lastBankTry = 0;

/**
 * Connect the demo organisation to Gaian's sandbox as a payer. Gaian being
 * down must not take the demo down: on failure the demo pays wallets and
 * tries again a few minutes later.
 */
async function connectDemoBank(org: Org): Promise<Org> {
  if (org.gaian_user_id || !gaian()?.isSandbox || Date.now() - lastBankTry < 5 * 60_000) return org;
  lastBankTry = Date.now();
  try {
    await connectGaianSandbox(org.id);
    return (await getOrg(org.id)) as Org;
  } catch (e) {
    console.warn(
      "Demo: Gaian sandbox not reachable, paying wallets for now:",
      (e as Error).message,
    );
    return org;
  }
}

/** Keep the demo treasury stocked: the demo signers buy test USDC with the treasury's test XLM. */
async function topUp(org: Org) {
  await refillXlm(org.treasury, 3000);
  if (Number(await usdcBalance(net, org.treasury)) >= 60) return;
  const [ceo, admin] = demoKeys() as [Keypair, Keypair];
  const tx = new TransactionBuilder(await horizon(net).loadAccount(org.treasury), {
    fee: "1000",
    networkPassphrase: net.passphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "2000",
        destination: org.treasury,
        destAsset: net.usdc,
        destAmount: "150",
        path: [],
      }),
    )
    .setTimeout(120)
    .build();
  tx.sign(ceo, admin);
  await submit(net, tx);
}

/**
 * The run a judge sees: four recipients in four countries, details already
 * added, signed by the CEO, waiting for the admin's signature.
 */
export async function demoRunForJudge(): Promise<string> {
  return (await waitingDemoRun()) ?? newJudgeRun();
}

/**
 * Prepare the next judge run ahead of time, so /demo answers at once instead
 * of opening a run on testnet while the judge waits. Called after a demo run
 * gets funded.
 */
export async function warmDemoRun(): Promise<void> {
  if (!(await waitingDemoRun())) await newJudgeRun();
}

async function waitingDemoRun(): Promise<string | null> {
  const org = await demoOrg();
  const d = await db();
  // Approval windows are 24 hours; hand out runs with most of that left, and
  // once bank payouts work, only runs that use them.
  const [recent] = await d.query<{ id: string }>(
    `select id from runs r where org_id=$1 and status='awaiting' and created_at > now() - interval '12 hours'
       and ($2::boolean = false or exists (select 1 from lines l where l.run_id = r.id and l.bank_name is not null))
     order by created_at desc limit 1`,
    [org.id, bankReady(org)],
  );
  return recent?.id ?? null;
}

// Shared by every route in this process (Next.js may load this module once per route).
const shared = globalThis as unknown as { podiumCreatingRun?: Promise<string> | null };

/** One run at a time: two judges arriving together share the new run. */
function newJudgeRun(): Promise<string> {
  if (shared.podiumCreatingRun) return shared.podiumCreatingRun;
  const creating = (async () => {
    const org = await demoOrg();
    await topUp(org);
    return prepareRun(
      org,
      "1st place, Team Quipu",
      [
        { name: "Linh Tran", team: "Team Quipu", amount: "8" },
        { name: "Rafael Souza", team: "Team Quipu", amount: "6" },
        { name: "Minh Pham", team: "Team Quipu", amount: "6" },
        { name: "Tomás Vidal", team: "Team Quipu", amount: "5" },
        { name: DEMO_JUDGE, amount: "1" },
      ],
      1,
    );
  })().finally(() => {
    shared.podiumCreatingRun = null;
  });
  shared.podiumCreatingRun = creating;
  return creating;
}

/** Create a demo run with recipient details filled in and the CEO's signature on it. */
async function prepareRun(
  org: Org,
  title: string,
  lines: { name: string; team?: string; amount: string }[],
  /** How many lines at the end stay without payout details. */
  leaveOpen = 0,
) {
  const bank = bankReady(org);
  const { id } = await createRun(org.id, { title, approvalHours: 24, claimDays: 30, lines });
  const links = await claimLinks(id);
  const qrs = [SANDBOX_QR.VN, SANDBOX_QR.BR, SANDBOX_QR.VN];
  const fill = links.slice(0, links.length - leaveOpen);
  for (const [i, l] of fill.entries()) {
    const isWalletLine = i === fill.length - 1;
    if (bank && !isWalletLine) await confirmQr(l.token, qrs[i % qrs.length] as string);
    else await claimToWallet(l.token, Keypair.random().publicKey()); // each person their own wallet
  }
  await signAs(id, 0);
  return id;
}

async function signAs(runId: string, index: number) {
  const run = await getRun(runId);
  const key = demoKeys()[index] as Keypair;
  const env = TransactionBuilder.fromXDR(run?.fund_xdr as string, net.passphrase);
  env.sign(key);
  return addApproval(runId, env.toXDR());
}

/**
 * History for the demo organisation: an earlier run approved by the CEO and
 * Finance, paid, and closed with one unclaimed line returned.
 */
async function seedHistory(org: Org) {
  const id = await prepareRun(
    org,
    "3rd place and mentor prizes",
    [
      { name: "Camila Reyes", amount: "5" },
      { name: "Bao Nguyen", amount: "4" },
      { name: "Diego Alves", amount: "3" },
      { name: "Elif Yilmaz", amount: "2" },
    ],
    1,
  );
  await signAs(id, 2);
  await payReadyLines(id);
  await closeRun(id);
}

/** Sign a demo run as approver 2 (Admin). Only ever for the demo organisation. */
/**
 * Demo payouts per hour, whoever signs them. Each one spends the demo
 * treasury's test USDC and locks operator XLM, so without a cap one script
 * could empty the demo for everyone.
 */
export const DEMO_RUNS_PER_HOUR = 20;

let signing: Promise<unknown> = Promise.resolve();

/** One demo signature at a time, so parallel requests cannot pass the cap together. */
export function demoSign(runId: string) {
  const next = signing.then(() => signDemoRun(runId));
  signing = next.catch(() => undefined);
  return next;
}

async function signDemoRun(runId: string) {
  const run = await getRun(runId);
  if (!run) throw new UserError("Run not found", 404);
  const org = await getOrg(run.org_id);
  if (!org?.is_demo) throw new UserError("Demo signing only works on the demo organisation", 403);
  const [{ n }] = (await (
    await db()
  ).query<{ n: number }>(
    "select count(*)::int as n from events where org_id=$1 and kind='run.funded' and created_at > now() - interval '1 hour'",
    [org.id],
  )) as [{ n: number }];
  if (n >= DEMO_RUNS_PER_HOUR)
    throw new UserError(
      `The demo has paid out ${n} runs in the last hour, its limit for testnet funds. This run stays ready: sign it in a few minutes, or open the organisation to see earlier runs and their payouts.`,
      429,
    );
  const admin = demoKeys()[1] as Keypair;
  const env = TransactionBuilder.fromXDR(run.fund_xdr, net.passphrase);
  env.sign(admin);
  const r = await addApproval(runId, env.toXDR());
  if (r.funded) await payReadyLines(runId);
  return r;
}

/** The claim link of the demo run's open "judge" line, so judges can try the recipient's page. */
export async function demoJudgeClaim(runId: string): Promise<string | null> {
  const run = await getRun(runId);
  const org = run ? await getOrg(run.org_id) : null;
  if (!run || !org?.is_demo) return null;
  const links = await claimLinks(runId);
  const lines = await (await db()).query<{ id: string; name: string }>(
    "select id, name from lines where run_id=$1",
    [runId],
  );
  const judge = lines.find((l) => l.name === DEMO_JUDGE);
  return links.find((l) => l.lineId === judge?.id)?.token ?? null;
}
