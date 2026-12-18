import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/ActionButton";
import { RunBadge } from "@/components/Status";
import { f } from "@/i18n";
import { getI18n } from "@/i18n/server";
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
  const { lang, t } = await getI18n();
  const o = t.org;
  if (!admin && !org.is_demo) {
    return (
      <div className="wrap page-head" style={{ maxWidth: 560 }}>
        <h1>{org.name}</h1>
        <p className="muted" style={{ marginTop: 12 }}>
          {o.adminOnly}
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
          <p className="small muted">{o.label}</p>
          <h1>{org.name}</h1>
        </div>
        <div className="row">
          <Link className="btn btn-quiet" href={`/o/${org.id}/ledger`}>
            {o.ledger}
          </Link>
          {admin ? (
            <Link className="btn" href={`/o/${org.id}/runs/new`}>
              {o.newRun}
            </Link>
          ) : (
            <Link className="btn" href="/demo" prefetch={false}>
              {t.home.openDemo}
            </Link>
          )}
        </div>
      </div>
      <div className="grid-2">
        <section className="card" aria-labelledby="runs-title">
          <div className="sheet-head">
            <h2 id="runs-title">{o.runs}</h2>
          </div>
          {runs.length === 0 ? (
            <p className="muted" style={{ padding: "0 24px 24px" }}>
              {o.noRuns}
            </p>
          ) : (
            <ul className="lines">
              {runs.map((r, i) => (
                <li key={r.id} className="line">
                  <span className="cc">#{r.number}</span>
                  <div className="who">
                    <Link href={`/r/${r.id}`} className="name">
                      {r.title}
                    </Link>
                    <div className="sub">
                      {f(o.runSub, {
                        signed: weights[i] ?? 0,
                        needed: org.threshold,
                        time: time(r.created_at, lang),
                      })}
                    </div>
                  </div>
                  <span className="amt">{usd(r.total)} USDC</span>
                  <RunBadge status={r.status} sent={r.sent} lines={r.lines} t={t.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="stack">
          <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <h3>{o.treasury}</h3>
            <p style={{ fontSize: 28, fontWeight: 600 }} className="mono">
              {usd(chain.usdc)} <span style={{ fontSize: 15 }}>USDC</span>
            </p>
            <p className="small">
              <a href={accountUrl(org.treasury)} className="mono">
                {short(org.treasury, 6)}
              </a>{" "}
              ·{" "}
              {f(o.rule, {
                threshold: org.threshold,
                total: signers.reduce((a, s) => a + s.weight, 0),
              })}{" "}
              · {chain.masterWeight === 0 ? o.keyOff : o.keyOn}
            </p>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {signers.map((s) => (
                <li key={s.public_key}>
                  {s.role}
                  {s.name ? ` (${s.name})` : ""}:{" "}
                  <span className="mono">{short(s.public_key)}</span>
                  {s.weight > 1 ? ` · ${f(o.weight, { n: s.weight })}` : ""}
                </li>
              ))}
            </ul>
            <p className="small muted">{o.topUp}</p>
          </div>
          <div className="card card-pad stack" style={{ "--gap": "12px" } as React.CSSProperties}>
            <h3>{o.gaianTitle}</h3>
            {!gaianReady ? (
              <p className="small muted">{o.gaianNoKey}</p>
            ) : org.gaian_user_id ? (
              <p className="small">{o.gaianConnected}</p>
            ) : !admin ? (
              <p className="small muted">{o.gaianNotConnected}</p>
            ) : (
              <>
                <p className="small muted">{o.gaianExplain}</p>
                <ActionButton
                  url={`/api/orgs/${org.id}/gaian`}
                  label={o.connect}
                  busyLabel={o.connecting}
                />
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
