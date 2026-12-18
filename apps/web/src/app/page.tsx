import Link from "next/link";
import { after } from "next/server";
import { RunSheet } from "@/components/RunSheet";
import type { Dict, Lang } from "@/i18n";
import { getI18n } from "@/i18n/server";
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
       and not exists (select 1 from lines l where l.run_id=r.id and l.status = 'failed')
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

/** Sources for the quotes; their text is in the dictionaries (home.quotes), in the same order. */
const QUOTE_LINKS = [
  "https://community.vercel.com/t/vercel-hackathon-05-2026-awards-they-havent-arrived-yet-mendoza-argentina/45333",
  "https://forum.dfinity.org/t/40-days-since-supernova-and-dfinity-still-has-not-paid-prizes-to-any-of-the-winners-edit-resolved-as-of-late-august/14786",
  "https://forum.safe.global/t/revisiting-the-prize-distribution-process-of-hackathon-a-call-for-simplification-and-transparency/4721",
];

export default async function Home() {
  // Have a judge run ready before anyone clicks "Open the demo run".
  if (process.env.DEMO_SIGNER_SECRETS)
    after(() => warmDemoRun().catch((e) => console.error("could not prepare a demo run", e)));
  const [hero, p, { lang, t }] = await Promise.all([heroRun(), proof(), getI18n()]);
  const h = t.home;
  return (
    <>
      <section className="wrap" style={{ padding: "56px 24px 40px" }}>
        <div className="hero-grid">
          <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
            <h1 style={{ fontSize: "clamp(36px, 5vw, 56px)", lineHeight: 1.05 }}>{h.title}</h1>
            <p className="muted" style={{ fontSize: 17, maxWidth: 520 }}>
              {h.body}
            </p>
            <div className="row">
              <Link className="btn" href="/demo" prefetch={false}>
                {h.openDemo}
              </Link>
              <Link className="btn btn-quiet" href="/new">
                {h.setUp}
              </Link>
            </div>
            <p className="small faint">{h.note}</p>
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
                  t={t}
                  lang={lang}
                />
                <p className="small faint" style={{ marginTop: 8 }}>
                  {h.liveData}{" "}
                  {hero.run.fund_tx ? <a href={txUrl(hero.run.fund_tx)}>{h.seeFunding}</a> : null}
                </p>
              </>
            ) : (
              <ExampleSheet t={t} lang={lang} />
            )}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px" }}>
        <h2 style={{ marginBottom: 20 }}>{h.lateTitle}</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 20,
          }}
        >
          {h.quotes.map((q, i) => (
            <figure key={QUOTE_LINKS[i]} className="card card-pad" style={{ margin: 0 }}>
              <blockquote style={{ margin: 0, fontSize: 17 }}>{q.text}</blockquote>
              <figcaption className="small muted" style={{ marginTop: 12 }}>
                <a href={QUOTE_LINKS[i]} rel="noreferrer">
                  {q.who}
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px" }}>
        <h2 style={{ marginBottom: 20 }}>{h.howTitle}</h2>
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
          {h.steps.map(({ title, body }, i) => (
            <li
              key={title}
              className="card card-pad stack"
              style={{ "--gap": "8px" } as React.CSSProperties}
            >
              <span className="mono small faint">0{i + 1}</span>
              <h3>{title}</h3>
              <p className="small muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {p && p.runs > 0 ? (
        <section className="wrap" style={{ padding: "40px 24px" }}>
          <h2 style={{ marginBottom: 20 }}>{h.runningTitle}</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 20,
            }}
          >
            {[
              [p.runs, h.statRuns],
              ...(p.paid > 0 ? [[p.paid, h.statBank]] : []),
              [p.claimable, h.statClaimable],
              ...(p.median !== null ? [[`${Math.round(p.median)} s`, h.statMedian]] : []),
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
            <h2>{h.protectTitle}</h2>
            <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
              {h.protect.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <div className="stack">
            <h2>{h.limitsTitle}</h2>
            <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
              {h.limits.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 24px 0" }}>
        <div className="card card-pad spread">
          <h2>{h.cta}</h2>
          <Link className="btn" href="/demo" prefetch={false}>
            {h.openDemo}
          </Link>
        </div>
      </section>
    </>
  );
}

function ExampleSheet({ t, lang }: { t: Dict; lang: Lang }) {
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
        t={t}
        lang={lang}
      />
      <p className="small faint" style={{ marginTop: 8 }}>
        {t.home.example}
      </p>
    </>
  );
}
