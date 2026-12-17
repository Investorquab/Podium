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
} from "@/lib/podium";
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
            {admin || org.is_demo ? <Link href={`/o/${org.id}`}>{org.name}</Link> : org.name} · Run{" "}
            {run.number}
          </p>
          <h1>{run.title}</h1>
        </div>
        <RunBadge
          status={run.status}
          sent={lines.filter((l) => SENT.includes(l.status)).length}
          lines={lines.length}
        />
      </div>
      {org.is_demo ? (
        <p className="warn" style={{ marginBottom: 20 }}>
          Demo organisation on Stellar testnet.{" "}
          {bankReady(org)
            ? "Bank deposits are simulated by Gaian's sandbox; every Stellar transaction below is real and linked."
            : "Every Stellar transaction below is real and linked. Bank payouts through Gaian are not available on this server right now, so each person is paid as a claimable balance to a Stellar wallet."}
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
        />
        <aside className="stack">
          {org.is_demo && run.status === "awaiting" ? (
            <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
              <h3>Judges: sign as approver 2</h3>
              <p className="small muted">
                The CEO has signed. Add the admin&apos;s signature with the demo key held by this
                testnet demo, and watch the payout account get funded and the payouts go out.
              </p>
              <ActionButton
                url={`/api/demo/sign/${run.id}`}
                label="Sign as approver 2"
                busyLabel="Signing and funding…"
              />
            </div>
          ) : null}
          {org.is_demo && run.status === "funded" ? (
            <div className="card card-pad stack" style={{ "--gap": "10px" } as React.CSSProperties}>
              <h3>Approved: two of three signed</h3>
              <p className="small muted">
                The network accepted one payment of {usd(run.total)} USDC from the treasury into
                this run&apos;s payout account, then Podium paid each confirmed line from it. The
                funding and every payout link to Stellar Expert below.
              </p>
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
              <h3>Try the recipient&apos;s side</h3>
              <p className="small muted">
                The last line is yours. Open its claim link (best on a phone) and add{" "}
                {bankReady(org) ? "a bank QR or a Stellar wallet" : "a Stellar wallet address"}.
              </p>
              <Link href={`/c/${judgeClaim}`}>Open your claim link</Link>
            </div>
          ) : null}
          <div className="card card-pad">
            <h3 style={{ marginBottom: 12 }}>On Stellar</h3>
            <dl className="kv">
              <dt>Treasury</dt>
              <dd>
                <a href={accountUrl(org.treasury)} className="mono small">
                  {short(org.treasury, 6)}
                </a>{" "}
                <span className="small muted">{org.threshold} signatures needed</span>
              </dd>
              <dt>Payout account</dt>
              <dd>
                <a href={accountUrl(run.payout_public)} className="mono small">
                  {short(run.payout_public, 6)}
                </a>
              </dd>
              {run.open_tx ? (
                <>
                  <dt>Opened</dt>
                  <dd>
                    <a href={txUrl(run.open_tx)} className="mono small">
                      {short(run.open_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.fund_tx ? (
                <>
                  <dt>Funded</dt>
                  <dd>
                    <a href={txUrl(run.fund_tx)} className="mono small">
                      {short(run.fund_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.close_tx ? (
                <>
                  <dt>Closed</dt>
                  <dd>
                    <a href={txUrl(run.close_tx)} className="mono small">
                      {short(run.close_tx, 6)}
                    </a>
                  </dd>
                </>
              ) : null}
              {run.status === "awaiting" ? (
                <>
                  <dt>Approval ends</dt>
                  <dd className="small">{time(run.expires_at)}</dd>
                </>
              ) : null}
              <dt>Claims until</dt>
              <dd className="small">{time(run.claim_deadline)}</dd>
            </dl>
            <p className="small muted" style={{ marginTop: 12 }}>
              The payout account is opened for this run only. The signers fund it with the approved
              total in one payment, Podium pays each person from it, and it is merged away when the
              run closes.
            </p>
            <PaymentLinks lines={lines} />
          </div>
          {admin ? (
            <div className="card card-pad stack" style={{ "--gap": "14px" } as React.CSSProperties}>
              <h3>Recipients</h3>
              <p className="small muted">
                Send each person their own link. They add their bank QR or a Stellar wallet; they
                never need an account.
              </p>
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
                          <ActionButton quiet url={`/api/lines/${l.id}/retry`} label="Try again" />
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
                    label="Close run and return what's left"
                    confirm="Close this run? Unclaimed money goes back to the treasury and the claim links stop working."
                    done={(r) => `Returned ${usd(String(r.returned ?? 0))} USDC to the treasury.`}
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
}: {
  lines: { name: string; stellar_tx: string | null; gaian_order_id: string | null }[];
}) {
  const paid = lines.filter((l) => l.stellar_tx);
  if (!paid.length) return null;
  return (
    <>
      <div className="divider" />
      <h3 style={{ marginBottom: 8, fontSize: 15 }}>Payouts</h3>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        {paid.map((l) => (
          <li key={l.stellar_tx}>
            {l.name}:{" "}
            <a href={txUrl(l.stellar_tx as string)} className="mono">
              {short(l.stellar_tx, 6)}
            </a>
            {l.gaian_order_id ? (
              <span className="muted"> · Gaian order {l.gaian_order_id}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
