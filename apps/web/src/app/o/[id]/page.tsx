import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { RunBadge } from "@/components/Status";
import { isAdmin } from "@/lib/auth";
import { accountUrl, short, time, usd } from "@/lib/format";
import { gaian } from "@/lib/gaian";
import { getApprovals, getOrg, getSigners, listRuns } from "@/lib/podium";
import { readTreasury } from "@/lib/stellar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Organisation", robots: { index: false } };

export default async function OrgPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await getOrg(id);
  if (!org) notFound();
  const admin = await isAdmin(org.id);
  if (!admin && !org.is_demo) {
    return (
      <div className="wrap page-head" style={{ maxWidth: 560 }}>
        <h1>{org.name}</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          This page is for the organisation&apos;s admin. Open it with your admin link. Approvers
          and recipients use the links they were sent.
        </p>
      </div>
    );
  }
  const [signers, runs, chain] = await Promise.all([
    getSigners(org.id),
    listRuns(org.id),
    readTreasury(org.treasury),
  ]);
  const weights = await Promise.all(
    runs.map(async (r) => {
      const signed = new Set(
        (await getApprovals(r.id)).filter((a) => a.signed_xdr).map((a) => a.signer),
      );
      return signers.reduce((acc, s) => acc + (signed.has(s.public_key) ? s.weight : 0), 0);
    }),
  );
  const gaianReady = gaian() !== null;
  return (
    <div className="wrap">
      <div className="page-head spread">
        <div className="stack" style={{ "--gap": "6px" } as React.CSSProperties}>
          <p className="small muted">Organisation</p>
          <h1>{org.name}</h1>
        </div>
        <div className="row">
          <Link className="btn btn-quiet" href={`/o/${org.id}/ledger`}>
            Ledger
          </Link>
          {admin ? (
            <Link className="btn" href={`/o/${org.id}/runs/new`}>
              New payout run
            </Link>
          ) : (
            <Link className="btn" href="/demo" prefetch={false}>
              Open the demo run
            </Link>
          )}
        </div>
      </div>
      <div className="grid-2">
        <section className="card" aria-labelledby="runs-title">
          <div className="sheet-head">
            <h2 id="runs-title">Payout runs</h2>
          </div>
          {runs.length === 0 ? (
            <p className="muted" style={{ padding: "0 24px 24px" }}>
              No runs yet. A run is a list of people and amounts that your signers approve together.
            </p>
          ) : (
            <ul className="lines">
              {runs.map((r, i) => (
                <li
                  key={r.id}
                  className="line"
                  style={{ gridTemplateColumns: "34px 1fr auto auto" }}
                >
                  <span className="cc">#{r.number}</span>
                  <div className="who">
                    <Link href={`/r/${r.id}`} className="name">
                      {r.title}
                    </Link>
                    <div className="sub">
                      {weights[i]} of {org.threshold} signatures · {time(r.created_at)}
                    </div>
                  </div>
                  <span className="amt">{usd(r.total)} USDC</span>
                  <RunBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="stack">
          <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <h3>Treasury</h3>
            <p style={{ fontSize: 28, fontWeight: 600 }} className="mono">
              {usd(chain.usdc)} <span style={{ fontSize: 15 }}>USDC</span>
            </p>
            <p className="small">
              <a href={accountUrl(org.treasury)} className="mono">
                {short(org.treasury, 6)}
              </a>{" "}
              · {org.threshold} of {signers.reduce((a, s) => a + s.weight, 0)} to pay ·{" "}
              {chain.masterWeight === 0 ? "setup key off" : "setup key still on"}
            </p>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {signers.map((s) => (
                <li key={s.public_key}>
                  {s.role}
                  {s.name ? ` (${s.name})` : ""}:{" "}
                  <span className="mono">{short(s.public_key)}</span>
                  {s.weight > 1 ? ` · weight ${s.weight}` : ""}
                </li>
              ))}
            </ul>
            <p className="small muted">
              Top up by sending USDC to the treasury address from any wallet.
            </p>
          </div>
          <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <h3>Bank payouts (Gaian)</h3>
            {!gaianReady ? (
              <p className="small muted">
                This Podium server has no Gaian key, so recipients can only claim with a Stellar
                wallet.
              </p>
            ) : org.gaian_user_id ? (
              <p className="small">
                Connected. Gaian checks the organisation as the payer; recipients only give a bank
                QR.
              </p>
            ) : !admin ? (
              <p className="small muted">Not connected.</p>
            ) : (
              <>
                <p className="small muted">
                  Gaian verifies the paying organisation once (KYC). In the sandbox this uses test
                  data and is approved in seconds.
                </p>
                <ActionButton
                  url={`/api/orgs/${org.id}/gaian`}
                  label="Connect Gaian sandbox"
                  busyLabel="Verifying with test data…"
                />
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
