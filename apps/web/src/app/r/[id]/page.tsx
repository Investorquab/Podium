import { sep7TxUri } from "@podium/core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ActionButton } from "@/components/ActionButton";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CopyLinks } from "@/components/CopyLinks";
import { RunSheet } from "@/components/RunSheet";
import { SignPanel } from "@/components/SignPanel";
import { RunBadge, SENT } from "@/components/Status";
import { f, type Lang, lineName, localeOf } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { isAdmin } from "@/lib/auth";
import { demoJudgeClaim } from "@/lib/demo";
import { env } from "@/lib/env";
import { accountUrl, short, time, txUrl, usd } from "@/lib/format";
import {
  bankReady,
  claimLinks,
  getApprovals,
  getLines,
  getOrg,
  getRun,
  getSigners,
  type Line,
} from "@/lib/podium";
import { percent, rateNumber, rateReceipt } from "@/lib/rates";
import { net } from "@/lib/stellar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payout run", robots: { index: false } };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await getRun(id);
  if (!run) notFound();
  const org = await getOrg(run.org_id);
  if (!org) notFound();
  const [lines, signers, approvals, admin] = await Promise.all([
    getLines(run.id),
    getSigners(org.id),
    getApprovals(run.id),
    isAdmin(org.id),
  ]);
  const { lang, t } = await getI18n();
  const r = t.run;
  const base = env().PUBLIC_URL;
  const sep7 = sep7TxUri({
    xdr: run.fund_xdr,
    passphrase: net.passphrase,
    callback: `${base}/api/runs/${run.id}/sign`,
    msg: `Podium: approve ${org.name} run ${run.number}, ${usd(run.total)} USDC to ${lines.length} people`.slice(
      0,
      300,
    ),
  });
  const qr =
    run.status === "awaiting"
      ? await QRCode.toDataURL(sep7, { margin: 1, width: 360, errorCorrectionLevel: "L" })
      : "";
  const links = admin
    ? (await claimLinks(run.id)).map((l) => ({
        name: lines.find((x) => x.id === l.lineId)?.name ?? "",
        url: `${base}/c/${l.token}`,
      }))
    : [];
  const judgeClaim = org.is_demo ? await demoJudgeClaim(run.id) : null;
  const inFlight =
    run.status === "funding" ||
    lines.some((l) => l.status === "paying" || l.status === "processing");

  return (
    <div className="wrap">
      {inFlight || run.status === "awaiting" ? (
        <AutoRefresh ping={inFlight ? `/api/runs/${run.id}/refresh` : undefined} />
      ) : null}
      <div className="page-head spread">
        <div className="stack" style={{ "--gap": "6px" } as React.CSSProperties}>
          <p className="small muted">
            {admin || org.is_demo ? <Link href={`/o/${org.id}`}>{org.name}</Link> : org.name} ·{" "}
            {f(r.run, { n: run.number })}
          </p>
          <h1>{run.title}</h1>
        </div>
        <RunBadge
          status={run.status}
          sent={lines.filter((l) => SENT.includes(l.status)).length}
          lines={lines.length}
          t={t.status}
        />
      </div>
      {org.is_demo ? (
        <p className="warn" style={{ marginBottom: 20 }}>
          {r.demo} {bankReady(org) ? r.demoBank : r.demoNoBank}
        </p>
      ) : null}
      <div className="grid-2">
        <RunSheet
          orgName={org.name}
          run={run}
          lines={lines}
          signers={signers}
          approvals={approvals}
          threshold={org.threshold}
          t={t}
          lang={lang}
        />
        <aside className="stack">
          {org.is_demo && run.status === "awaiting" ? (
            <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
              <h3>{r.judgesTitle}</h3>
              <p className="small muted">{r.judgesBody}</p>
              <ActionButton
                url={`/api/demo/sign/${run.id}`}
                label={r.signAs2}
                busyLabel={r.signing}
              />
            </div>
          ) : null}
          {org.is_demo && run.status === "funded" ? (
            <div className="card card-pad stack" style={{ "--gap": "10px" } as React.CSSProperties}>
              <h3>{r.approvedTitle}</h3>
              <p className="small muted">{f(r.approvedBody, { total: usd(run.total) })}</p>
            </div>
          ) : null}
          {run.status === "awaiting" ? (
            <div className="card card-pad">
              <SignPanel
                runId={run.id}
                xdr={run.fund_xdr}
                sep7={sep7}
                qr={qr}
                signers={signers.map((s) => s.public_key)}
              />
            </div>
          ) : null}
          {judgeClaim && (run.status === "awaiting" || run.status === "funded") ? (
            <div className="card card-pad stack" style={{ "--gap": "10px" } as React.CSSProperties}>
              <h3>{r.tryTitle}</h3>
              <p className="small muted">
                {f(r.tryBody, { what: bankReady(org) ? r.tryBank : r.tryWallet })}
              </p>
              <Link href={`/c/${judgeClaim}`}>{r.openClaim}</Link>
            </div>
          ) : null}
          <div className="card card-pad">
            <h3 style={{ marginBottom: 12 }}>{r.onStellar}</h3>
            <dl className="kv">
              <dt>{r.treasury}</dt>
              <dd>
                <a href={accountUrl(org.treasury)} className="mono small">
                  {short(org.treasury, 6)}
                </a>{" "}
                <span className="small muted">{f(r.sigsNeeded, { n: org.threshold })}</span>
              </dd>
              <dt>{r.payoutAccount}</dt>
              <dd>
                <a href={accountUrl(run.payout_public)} className="mono small">
                  {short(run.payout_public, 6)}
                </a>
              </dd>
              {run.open_tx ? (
                <>
                  <dt>{r.opened}</dt>
                  <dd>
                    <a href={txUrl(run.open_tx)} className="mono small">
                      {short(run.open_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.fund_tx ? (
                <>
                  <dt>{r.funded}</dt>
                  <dd>
                    <a href={txUrl(run.fund_tx)} className="mono small">
                      {short(run.fund_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.close_tx ? (
                <>
                  <dt>{r.closed}</dt>
                  <dd>
                    <a href={txUrl(run.close_tx)} className="mono small">
                      {short(run.close_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.status === "awaiting" ? (
                <>
                  <dt>{r.approvalEnds}</dt>
                  <dd className="small">{time(run.expires_at, lang)}</dd>
                </>
              ) : null}
              <dt>{r.claimsUntil}</dt>
              <dd className="small">{time(run.claim_deadline, lang)}</dd>
            </dl>
            <p className="small muted" style={{ marginTop: 12 }}>
              {r.payoutNote}
            </p>
            <PaymentLinks
              lines={lines}
              title={r.payouts}
              order={r.gaianOrder}
              rate={r.rate}
              vsMarket={r.vsMarket}
              lang={lang}
              judge={t.sheet.judge}
            />
          </div>
          {admin ? (
            <div className="card card-pad stack" style={{ "--gap": "14px" } as React.CSSProperties}>
              <h3>{r.recipients}</h3>
              <p className="small muted">{r.recipientsBody}</p>
              <CopyLinks links={links} />
              {lines.some((l) => l.status === "failed") ? (
                <>
                  <div className="divider" />
                  {lines
                    .filter((l) => l.status === "failed")
                    .map((l) => (
                      <div
                        key={l.id}
                        className="stack"
                        style={{ "--gap": "6px" } as React.CSSProperties}
                      >
                        <p className="small">
                          <strong>{l.name}</strong>: {l.error}
                        </p>
                        {!l.stellar_tx ? (
                          <ActionButton quiet url={`/api/lines/${l.id}/retry`} label={r.tryAgain} />
                        ) : null}
                      </div>
                    ))}
                </>
              ) : null}
              {run.status === "funded" ? (
                <>
                  <div className="divider" />
                  <ActionButton
                    quiet
                    url={`/api/runs/${run.id}/close`}
                    label={r.close}
                    confirm={r.closeConfirm}
                    done={r.returned}
                  />
                </>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function PaymentLinks({
  lines,
  title,
  order,
  rate,
  vsMarket,
  lang,
  judge,
}: {
  lines: Line[];
  title: string;
  order: string;
  rate: string;
  vsMarket: string;
  lang: Lang;
  judge: string;
}) {
  const locale = localeOf(lang);
  const paid = lines.filter((l) => l.stellar_tx);
  if (!paid.length) return null;
  return (
    <>
      <div className="divider" />
      <h3 style={{ marginBottom: 8, fontSize: 15 }}>{title}</h3>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        {paid.map((l) => (
          <li key={l.stellar_tx}>
            {lineName(l.name, { sheet: { judge } })}:{" "}
            <a href={txUrl(l.stellar_tx as string)} className="mono">
              {short(l.stellar_tx, 6)}
            </a>
            {l.gaian_order_id ? (
              <span className="muted"> · {f(order, { id: l.gaian_order_id })}</span>
            ) : null}
            <RateNote line={l} rate={rate} vsMarket={vsMarket} locale={locale} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** The rate receipt in one line: Gaian's rate, and the difference from Reflector's when it has one. */
function RateNote({
  line,
  rate,
  vsMarket,
  locale,
}: {
  line: Line;
  rate: string;
  vsMarket: string;
  locale: string;
}) {
  const r = line.gaian_order_id ? rateReceipt(line) : null;
  if (!r) return null;
  return (
    <span className="muted">
      {" · "}
      {f(rate, { rate: rateNumber(r.gaian, locale), currency: r.currency })}
      {r.difference !== null && r.market !== null
        ? `, ${f(vsMarket, { pct: percent(r.difference, locale), market: rateNumber(r.market, locale) })}`
        : ""}
    </span>
  );
}
