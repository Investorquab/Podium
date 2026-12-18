import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { type Dict, f, type Lang, lineName } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { isAdmin } from "@/lib/auth";
import { countryName, short, time, txUrl, usd } from "@/lib/format";
import { getOrg, type LedgerEvent, ledger } from "@/lib/podium";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ledger", robots: { index: false } };

function describe(e: LedgerEvent, t: Dict["ledger"]["ev"], lang: Lang): string {
  const raw = e.detail as Record<string, string | number | string[] | undefined>;
  const d: Record<string, string> = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, v === undefined ? "" : String(v)]),
  );
  switch (e.kind) {
    case "org.created":
      return f(t.orgCreated, d);
    case "org.gaian_connected":
      return t.gaianConnected;
    case "run.created":
      return f(t.runCreated, d);
    case "run.signed":
      return f(t.runSigned, { role: d.role || t.signer });
    case "run.funded":
      return f(t.runFunded, d);
    case "run.fund_failed":
      return t.fundFailed;
    case "line.confirmed":
      return d.via === "bank"
        ? f(t.confirmedBank, { bank: d.bank ?? "", country: countryName(d.country ?? "", lang) })
        : t.choseWallet;
    case "line.sent":
      return f(t.sent, d);
    case "line.paid":
      return f(t.paid, d);
    case "line.claimable":
      return f(t.claimable, d);
    case "line.failed":
      return f(t.failed, { error: d.error || d.gaian || "" });
    case "line.verify_pending":
      return t.verifyPending;
    case "run.closed":
      return f(t.closed, { returned: usd(d.returned ?? "0") });
    default:
      return e.kind;
  }
}

export default async function LedgerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await getOrg(id);
  if (!org) notFound();
  if (!org.is_demo && !(await isAdmin(org.id))) redirect(`/o/${org.id}`);
  const events = await ledger(org.id);
  const { lang, t } = await getI18n();
  const l = t.ledger;
  return (
    <div className="wrap">
      <div className="page-head stack" style={{ "--gap": "6px" } as React.CSSProperties}>
        <p className="small muted">
          <Link href={`/o/${org.id}`}>{org.name}</Link>
        </p>
        <h1>{l.title}</h1>
        <p className="muted">{l.intro}</p>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="ledger">
          <thead>
            <tr>
              <th>{l.when}</th>
              <th>{l.what}</th>
              <th>{l.run}</th>
              <th>{l.stellar}</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                  {time(e.created_at, lang)}
                </td>
                <td>
                  {e.line_name ? <strong>{lineName(e.line_name, t)}: </strong> : null}
                  {describe(e, l.ev, lang)}
                </td>
                <td className="small" style={{ whiteSpace: "nowrap" }}>
                  {e.run_id ? (
                    <Link href={`/r/${e.run_id}`}>{f(l.runN, { n: e.run_number ?? "" })}</Link>
                  ) : (
                    ""
                  )}
                </td>
                <td className="small">
                  {e.tx_hash ? (
                    <a className="mono" href={txUrl(e.tx_hash)}>
                      {short(e.tx_hash, 6)}
                    </a>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
