import Link from "next/link";
import { after } from "next/server";
import { RunSheet } from "@/components/RunSheet";
import { db } from "@/lib/db";
import { warmDemoRun } from "@/lib/demo";
import { txUrl } from "@/lib/format";
import {
  getApprovals,
  getLines,
  getOrg,
  getRun,
  getSigners,
  type Line,
  type Run,
} from "@/lib/podium";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function heroRun() {
  try {
    const [row] = await (await db()).query<{ id: string }>(
      `select r.id from runs r join orgs o on o.id=r.org_id
       where o.is_demo and r.status in ('funded','closed')
       and exists (select 1 from lines l where l.run_id=r.id and l.status in ('paid','claimable'))
       order by r.created_at desc limit 1`,
    );
    if (!row) return null;
    const run = (await getRun(row.id)) as Run;
    const org = (await getOrg(run.org_id)) as NonNullable<Awaited<ReturnType<typeof getOrg>>>;
    return {
      run,
      org,
      lines: await getLines(run.id),
      signers: await getSigners(org.id),
      approvals: await getApprovals(run.id),
    };
  } catch {
    return null;
  }
}

async function proof() {
  try {
    const [p] = await (await db()).query<{
      runs: number;
      paid: number;
      claimable: number;
      refused: number;
      median: number | null;
    }>(
      `select (select percentile_cont(0.5) within group (order by extract(epoch from (e.created_at - f.created_at)))
                 from events e join events f on f.run_id = e.run_id and f.kind = 'run.funded'
                 where e.kind in ('line.paid','line.claimable'))::float as median,
              (select count(*) from runs where fund_tx is not null)::int as runs,
              (select count(*) from lines where status='paid')::int as paid,
              (select count(*) from lines where status='claimable')::int as claimable,
              (select count(*) from events where kind='run.fund_failed')::int as refused`,
    );
    return p ?? null;
  } catch {
    return null;
  }
}

const QUOTES = [
  {
    text: "Awards \u201chaven\u2019t arrived yet\u201d, two months after a hackathon in Mendoza.",
    who: "Parent of a 10-year-old winner in Argentina, Vercel community, July 2026",
    href: "https://community.vercel.com/t/vercel-hackathon-05-2026-awards-they-havent-arrived-yet-mendoza-argentina/45333",
  },
  {
    text: "After 40 days, \u201cnot a single winning team has been awarded their Supernova prize money\u201d.",
    who: "DFINITY developer forum, August 2022; most winners were paid later that month",
    href: "https://forum.dfinity.org/t/40-days-since-supernova-and-dfinity-still-has-not-paid-prizes-to-any-of-the-winners-edit-resolved-as-of-late-august/14786",
  },
  {
    text: "October\u2019s winners \u201chave yet to receive their well-deserved prize money as of February\u201d.",
    who: "Safe community forum, on a 2023 hackathon, February 2024",
    href: "https://forum.safe.global/t/revisiting-the-prize-distribution-process-of-hackathon-a-call-for-simplification-and-transparency/4721",
  },
];

export default async function Home() {
  // Have a judge run ready before anyone clicks "Open the demo run".
  if (process.env.DEMO_SIGNER_SECRETS)
    after(() => warmDemoRun().catch((e) => console.error("could not prepare a demo run", e)));
  const [hero, p] = await Promise.all([heroRun(), proof()]);
  return (
    <>
      <section className="wrap" style={{ padding: "56px 24px 40px" }}>
        <div className="hero-grid">
          <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
            <h1 style={{ fontSize: "clamp(36px, 5vw, 56px)", lineHeight: 1.05 }}>
              Pay people at their bank, after two of you sign.
            </h1>
            <p className="muted" style={{ fontSize: 17, maxWidth: 520 }}>
              Your team&apos;s USDC sits in a Stellar account that needs two signatures to move.
              Once two of you sign a payout run, each person is paid in dong, reais or pesos,
              straight to the bank QR they uploaded.
            </p>
            <div className="row">
              <Link className="btn" href="/demo" prefetch={false}>
                Open the demo run
              </Link>
              <Link className="btn btn-quiet" href="/new">
                Set up a treasury
              </Link>
            </div>
            <p className="small faint">
              Stellar testnet and Gaian&apos;s sandbox: the bank deposit is simulated, every Stellar
              transaction is real.
            </p>
          </div>
          <div>
            {hero ? (
              <>
                <RunSheet
                  orgName={hero.org.name}
                  run={hero.run}
                  lines={hero.lines}
                  signers={hero.signers}
                  approvals={hero.approvals}
                  threshold={hero.org.threshold}
                />
                <p className="small faint" style={{ marginTop: 8 }}>
                  Live demo data.{" "}
                  {hero.run.fund_tx ? (
                    <a href={txUrl(hero.run.fund_tx)}>See the funding transaction</a>
                  ) : null}
                </p>
              </>
            ) : (
              <ExampleSheet />
            )}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px" }}>
        <h2 style={{ marginBottom: 20 }}>When prize money comes late</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 20,
          }}
        >
          {QUOTES.map((q) => (
            <figure key={q.href} className="card card-pad" style={{ margin: 0 }}>
              <blockquote style={{ margin: 0, fontSize: 17 }}>{q.text}</blockquote>
              <figcaption className="small muted" style={{ marginTop: 12 }}>
                <a href={q.href} rel="noreferrer">
                  {q.who}
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px" }}>
        <h2 style={{ marginBottom: 20 }}>How a payout run works</h2>
        <ol
          className="steps"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 20,
            padding: 0,
            listStyle: "none",
            margin: 0,
          }}
        >
          {[
            [
              "Draft",
              "List who gets what in USDC. Split a team prize by shares; every member gets their own line and link.",
            ],
            [
              "Signed, 2 of 3",
              "Each approver signs one payment of the exact total in their own wallet. The Stellar network refuses fewer signatures.",
            ],
            [
              "Paying",
              "Recipients upload their bank QR and see their bank and name before confirming. Gaian pays them in local currency.",
            ],
            [
              "Closed",
              "Anything unclaimed goes back to the treasury. Recipients outside Gaian's countries claim with any Stellar wallet.",
            ],
          ].map(([t, d], i) => (
            <li
              key={t}
              className="card card-pad stack"
              style={{ "--gap": "8px" } as React.CSSProperties}
            >
              <span className="mono small faint">0{i + 1}</span>
              <h3>{t}</h3>
              <p className="small muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {p && p.runs > 0 ? (
        <section className="wrap" style={{ padding: "40px 24px" }}>
          <h2 style={{ marginBottom: 20 }}>Running on testnet now</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 20,
            }}
          >
            {[
              [p.runs, "runs approved and funded"],
              ...(p.paid > 0 ? [[p.paid, "bank payouts completed"]] : []),
              [p.claimable, "payouts held for a Stellar wallet"],
              ...(p.median !== null
                ? [[`${Math.round(p.median)} s`, "median from funding to each payout sent"]]
                : []),
            ].map(([n, l]) => (
              <div key={String(l)} className="card card-pad">
                <p className="mono" style={{ fontSize: 32 }}>
                  {n}
                </p>
                <p className="small muted">{l}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="wrap" style={{ padding: "40px 24px" }}>
        <div className="grid-2">
          <div className="stack">
            <h2>What protects the money</h2>
            <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
              <li>
                The treasury is a native Stellar multisig account with its own key switched off.
              </li>
              <li>
                Approvers sign a single payment of the exact total, which expires if not approved in
                time.
              </li>
              <li>
                Each run pays from its own account that holds only what was approved; leftovers go
                back.
              </li>
              <li>
                Podium refuses to sign a Gaian transaction unless it is exactly the order: amount,
                address and memo.
              </li>
              <li>Money only goes to the bank account the recipient confirmed by name.</li>
            </ul>
          </div>
          <div className="stack">
            <h2>Limits, honestly</h2>
            <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
              <li>Stellar testnet only. Bank deposits are simulated by Gaian&apos;s sandbox.</li>
              <li>
                Gaian pays bank QRs in Vietnam, Brazil, the Philippines, Argentina, Peru, Thailand,
                Indonesia and Colombia.
              </li>
              <li>Podium holds each run&apos;s payout key, limited to the approved amount.</li>
              <li>Not audited by a third party.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px 0" }}>
        <div className="card card-pad spread">
          <h2>Sign a run on testnet and watch it pay out.</h2>
          <Link className="btn" href="/demo" prefetch={false}>
            Open the demo run
          </Link>
        </div>
      </section>
    </>
  );
}

function ExampleSheet() {
  const now = new Date().toISOString();
  const run = { id: "x", number: 2, title: "1st place", total: "1000", status: "funded" } as Run;
  const mk = (p: Partial<Line>): Line => ({ id: String(p.name), status: "paid", ...p }) as Line;
  const lines = [
    mk({
      name: "Linh Tran",
      country: "VN",
      amount: "400",
      holder: "TRAN THI LINH",
      bank_name: "Vietcombank",
      account_hint: "••4821",
      fiat_amount: "10140000",
      fiat_currency: "VND",
    }),
    mk({
      name: "Rafael Souza",
      country: "BR",
      amount: "300",
      holder: "RAFAEL SOUZA",
      bank_name: "Nubank",
      account_hint: "••0193",
      fiat_amount: "1624.50",
      fiat_currency: "BRL",
      status: "processing",
    }),
    mk({
      name: "Tomás Vidal",
      wallet: "GBEXAMPLEXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX7Q2",
      amount: "300",
      status: "claimable",
    }),
  ];
  const signers = [
    { public_key: "a", weight: 1, role: "CEO", name: "Marta Ortiz" },
    { public_key: "b", weight: 1, role: "Admin", name: "Jun Kaya" },
    { public_key: "c", weight: 1, role: "Finance", name: "Sofía Rojas" },
  ];
  const approvals = [
    { signer: "a", signed_xdr: "x", created_at: now },
    { signer: "b", signed_xdr: "x", created_at: now },
  ];
  return (
    <>
      <RunSheet
        orgName="Example"
        run={run}
        lines={lines}
        signers={signers}
        approvals={approvals}
        threshold={2}
      />
      <p className="small faint" style={{ marginTop: 8 }}>
        Example layout. The live demo run replaces it once it has paid.
      </p>
    </>
  );
}
