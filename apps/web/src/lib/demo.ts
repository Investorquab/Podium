import "server-only";
import { buildTreasurySetup, friendbot, horizon, submit, usdcBalance } from "@podium/core";
import { Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { db } from "./db";
import { requireEnv } from "./env";
import { gaian } from "./gaian";
import { connectGaianSandbox } from "./gaian-org";
import {
  addApproval,
  claimLinks,
  claimToWallet,
  confirmQr,
  createOrg,
  createRun,
  getOrg,
  getRun,
  type Org,
  payReadyLines,
  UserError,
} from "./podium";
import { net } from "./stellar";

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

export async function demoOrg(): Promise<Org> {
  const [row] = await (await db()).query<{ id: string }>(
    "select id from orgs where is_demo order by created_at limit 1",
  );
  if (row) return (await getOrg(row.id)) as Org;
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
    },
    { isDemo: true },
  );
  if (gaian()?.isSandbox) await connectGaianSandbox(id);
  return (await getOrg(id)) as Org;
}

/** Keep the demo treasury stocked: the demo signers buy test USDC with the treasury's test XLM. */
async function topUp(org: Org) {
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
  const org = await demoOrg();
  const d = await db();
  const [recent] = await d.query<{ id: string }>(
    "select id from runs where org_id=$1 and status='awaiting' and created_at > now() - interval '20 minutes' order by created_at desc limit 1",
    [org.id],
  );
  if (recent) return recent.id;
  await topUp(org);
  const bank = gaian() !== null && !!org.gaian_user_id;
  const { id } = await createRun(org.id, {
    title: "1st place, Team Quipu",
    approvalHours: 24,
    claimDays: 30,
    lines: [
      { name: "Linh Tran", team: "Team Quipu", amount: "8" },
      { name: "Rafael Souza", team: "Team Quipu", amount: "6" },
      { name: "Minh Pham", team: "Team Quipu", amount: "6" },
      { name: "Tomás Vidal", team: "Team Quipu", amount: "5" },
    ],
  });
  const links = await claimLinks(id);
  const recipient = Keypair.random().publicKey();
  if (bank) {
    await confirmQr(links[0]?.token as string, SANDBOX_QR.VN);
    await confirmQr(links[1]?.token as string, SANDBOX_QR.BR);
    await confirmQr(links[2]?.token as string, SANDBOX_QR.VN);
  } else {
    for (const l of links.slice(0, 3)) await claimToWallet(l.token, recipient);
  }
  await claimToWallet(links[3]?.token as string, recipient);
  const run = await getRun(id);
  const [ceo] = demoKeys() as [Keypair];
  const env = TransactionBuilder.fromXDR(run?.fund_xdr as string, net.passphrase);
  env.sign(ceo);
  await addApproval(id, env.toXDR());
  return id;
}

/** Sign a demo run as approver 2 (Admin). Only ever for the demo organisation. */
export async function demoSign(runId: string) {
  const run = await getRun(runId);
  if (!run) throw new UserError("Run not found", 404);
  const org = await getOrg(run.org_id);
  if (!org?.is_demo) throw new UserError("Demo signing only works on the demo organisation", 403);
  const admin = demoKeys()[1] as Keypair;
  const env = TransactionBuilder.fromXDR(run.fund_xdr, net.passphrase);
  env.sign(admin);
  const r = await addApproval(runId, env.toXDR());
  if (r.funded) await payReadyLines(runId);
  return r;
}
