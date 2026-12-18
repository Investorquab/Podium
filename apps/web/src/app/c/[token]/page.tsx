import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { ClaimForm } from "@/components/ClaimForm";
import { LineBadge } from "@/components/Status";
import { type Dict, f, type Lang, lineName, localeOf, rich } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { countryName, fiat, short, time, txUrl, usd } from "@/lib/format";
import { bankReady, getClaim, type Line } from "@/lib/podium";
import { percent, rateNumber, rateReceipt } from "@/lib/rates";
import { net } from "@/lib/stellar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Your payout",
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const claim = await getClaim(token);
  if (!claim) notFound();
  const { line, run, org, team } = claim;
  const { lang, t } = await getI18n();
  const c = t.claim;
  const amount = <span className="claim-amount">{usd(line.amount)}</span>;
  const open = run.status === "awaiting" || run.status === "funded";
  const editable = open && ["waiting", "confirmed", "wallet", "failed"].includes(line.status);
  const inFlight = line.status === "paying" || line.status === "processing";
  return (
    <div className="wrap" style={{ maxWidth: 560 }}>
      {inFlight ? <AutoRefresh ping={`/api/runs/${run.id}/refresh`} /> : null}
      <div className="page-head stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <p className="small muted">
          {org.name} · {run.title}
        </p>
        <h1>
          {rich(
            line.status === "paid" ? c.paid : line.status === "claimable" ? c.claimable : c.coming,
            { name: lineName(line.name, t), amount },
          )}
        </h1>
        {editable ? <p className="muted">{bankReady(org) ? c.introBank : c.introWallet}</p> : null}
      </div>

      {team.length > 1 ? (
        <div className="card card-pad" style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 10 }}>{f(c.teamSplit, { team: line.team ?? "" })}</h3>
          <ul className="small" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {team.map((m) => (
              <li key={m.id} className="spread" style={{ padding: "4px 0" }}>
                <span>
                  {m.id === line.id ? (
                    <strong>
                      {m.name} {c.you}
                    </strong>
                  ) : (
                    m.name
                  )}
                </span>
                <span className="mono">{usd(m.amount)} USDC</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card card-pad stack">
        <div className="spread">
          <h2 className="h3">{c.title}</h2>
          <LineBadge status={line.status} t={t.status} />
        </div>
        {line.bank_name ? (
          <dl className="kv">
            <dt>{c.to}</dt>
            <dd>{line.holder}</dd>
            <dt>{c.bank}</dt>
            <dd>
              {line.bank_name} {line.account_hint} · {countryName(line.country, lang)}
            </dd>
            {line.fiat_amount ? (
              <>
                <dt>{c.amount}</dt>
                <dd className="mono">{fiat(line.fiat_amount, line.fiat_currency, lang)}</dd>
              </>
            ) : null}
            <RateRows line={line} c={c} lang={lang} />
          </dl>
        ) : null}
        {line.wallet ? (
          <dl className="kv">
            <dt>{c.wallet}</dt>
            <dd className="mono small">{short(line.wallet, 8)}</dd>
          </dl>
        ) : null}
        <StatusText
          status={line.status}
          runStatus={run.status}
          deadline={run.claim_deadline}
          t={t}
          lang={lang}
        />
        {line.stellar_tx ? (
          <p className="small">
            {c.stellarTx}{" "}
            <a className="mono" href={txUrl(line.stellar_tx)}>
              {short(line.stellar_tx, 6)}
            </a>
          </p>
        ) : null}
        {line.status === "claimable" && line.claimable_id ? (
          <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
            <div className="divider" style={{ margin: "4px 0" }} />
            <h3>{c.howToCollect}</h3>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                {rich(c.collect1, {
                  issuer: <span className="mono">{short(net.usdc.getIssuer(), 6)}</span>,
                })}
              </li>
              <li>{c.collect2}</li>
            </ol>
            <code className="mono small" style={{ overflowWrap: "anywhere" }}>
              {line.claimable_id}
            </code>
          </div>
        ) : null}
        {editable ? (
          <>
            <div className="divider" />
            <ClaimForm
              token={token}
              bankEnabled={bankReady(org)}
              current={line.bank_name ? "bank" : line.wallet ? "wallet" : null}
            />
          </>
        ) : null}
      </div>
      {editable ? (
        <p className="small faint" style={{ marginTop: 16 }}>
          {c.keepPrivate}
        </p>
      ) : null}
    </div>
  );
}

function StatusText({
  status,
  runStatus,
  deadline,
  t,
  lang,
}: {
  status: string;
  runStatus: string;
  deadline: string;
  t: Dict;
  lang: Lang;
}) {
  const waitingForApproval = runStatus === "awaiting";
  const s = t.claim.state;
  const map: Record<string, string> = {
    waiting: s.waiting,
    confirmed: waitingForApproval ? s.confirmedAwaiting : s.confirmed,
    wallet: waitingForApproval ? s.walletAwaiting : s.wallet,
    paying: s.paying,
    processing: s.processing,
    paid: s.paid,
    claimable: f(s.claimable, { deadline: time(deadline, lang) }),
    failed: s.failed,
    returned: s.returned,
  };
  if (runStatus === "expired") return <p className="error">{s.expired}</p>;
  return <p className="muted">{map[status]}</p>;
}

/** The rate receipt: what Gaian paid per USDC, next to Reflector's market rate when it has one. */
function RateRows({ line, c, lang }: { line: Line; c: Dict["claim"]; lang: Lang }) {
  const r = rateReceipt(line);
  if (!r) return null;
  const locale = localeOf(lang);
  return (
    <>
      <dt>{c.rate}</dt>
      <dd className="small">
        {f(c.rateValue, { rate: rateNumber(r.gaian, locale), currency: r.currency })}
      </dd>
      {r.market !== null && r.difference !== null && r.marketAt ? (
        <>
          <dt>{c.market}</dt>
          <dd className="small">
            {f(c.marketValue, {
              rate: rateNumber(r.market, locale),
              currency: r.currency,
              time: time(r.marketAt, lang),
            })}
          </dd>
          <dt>{c.difference}</dt>
          <dd className="small">{f(c.differenceValue, { pct: percent(r.difference, locale) })}</dd>
        </>
      ) : (
        <dd className="small muted" style={{ gridColumn: "1 / -1" }}>
          {f(c.marketNone, { currency: r.currency })}
        </dd>
      )}
    </>
  );
}
