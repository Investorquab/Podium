import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth";
import { short, time, txUrl, usd } from "@/lib/format";
import { getOrg, type LedgerEvent, ledger } from "@/lib/podium";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ledger", robots: { index: false } };

function describe(e: LedgerEvent): string {
  const d = e.detail as Record<string, string | number | string[] | undefined>;
  switch (e.kind) {
    case "org.created":
      return `Treasury registered, ${d.threshold} signatures to pay`;
    case "org.gaian_connected":
      return "Gaian payer verified (sandbox)";
    case "run.created":
      return `Run ${d.number} "${d.title}" opened for ${d.total} USDC`;
    case "run.signed":
      return `${d.role ?? "Signer"} signed`;
    case "run.funded":
      return `Run funded with ${d.total} USDC from the treasury`;
    case "run.fund_failed":
      return "Funding refused by the network";
    case "line.confirmed":
      return d.via === "bank"
        ? `confirmed a bank account (${d.bank}, ${d.country})`
        : "chose a Stellar wallet";
    case "line.sent":
      return `${d.usdc} USDC sent to Gaian for ${d.fiat} ${d.currency} (rate ${d.rate}, fee ${d.fee} USD), order ${d.orderId}`;
    case "line.paid":
      return `Bank payout completed (Gaian order ${d.orderId})`;
    case "line.claimable":
      return `${d.amount} USDC held as a claimable balance`;
    case "line.failed":
      return `Payout failed: ${d.error ?? d.gaian ?? ""}`;
    case "line.verify_pending":
      return "Sent to Gaian; verification will be retried";
    case "run.closed":
      return `Run closed, ${usd(String(d.returned))} USDC returned to the treasury`;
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
  return (
    <div className="wrap">
      <div className="page-head stack" style={{ "--gap": "6px" } as React.CSSProperties}>
        <p className="small muted">
          <Link href={`/o/${org.id}`}>{org.name}</Link>
        </p>
        <h1>Ledger</h1>
        <p className="muted">
          Everything that happened to this treasury&apos;s money, with the Stellar transaction for
          each step.
        </p>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="ledger">
          <thead>
            <tr>
              <th>When</th>
              <th>What happened</th>
              <th>Run</th>
              <th>Stellar</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>
                  {time(e.created_at)}
                </td>
                <td>
                  {e.line_name ? <strong>{e.line_name}: </strong> : null}
                  {describe(e)}
                </td>
                <td className="small" style={{ whiteSpace: "nowrap" }}>
                  {e.run_id ? <Link href={`/r/${e.run_id}`}>Run {e.run_number ?? ""}</Link> : ""}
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
