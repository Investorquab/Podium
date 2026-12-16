import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { ClaimForm } from "@/components/ClaimForm";
import { LineBadge } from "@/components/Status";
import { countryName, fiat, short, time, txUrl, usd } from "@/lib/format";
import { gaian } from "@/lib/gaian";
import { getClaim } from "@/lib/podium";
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
          {line.name},{" "}
          {line.status === "paid" ? (
            <>
              your <span className="claim-amount">{usd(line.amount)}</span> USDC was paid
            </>
          ) : line.status === "claimable" ? (
            <>
              <span className="claim-amount">{usd(line.amount)}</span> USDC is waiting for you on
              Stellar
            </>
          ) : (
            <>
              you have <span className="claim-amount">{usd(line.amount)}</span> USDC coming
            </>
          )}
        </h1>
        {editable ? (
          <p className="muted">
            {gaian() !== null
              ? "Podium pays it into your bank in your own currency. You only need the QR code your bank app shows for receiving money."
              : "Podium holds it for you on Stellar. Add the Stellar address you want it sent to."}
          </p>
        ) : null}
      </div>

      {team.length > 1 ? (
        <div className="card card-pad" style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 10 }}>{line.team}: the team prize, split</h3>
          <ul className="small" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {team.map((m) => (
              <li key={m.id} className="spread" style={{ padding: "4px 0" }}>
                <span>{m.id === line.id ? <strong>{m.name} (you)</strong> : m.name}</span>
                <span className="mono">{usd(m.amount)} USDC</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="card card-pad stack">
        <div className="spread">
          <h2 className="h3">Your payout</h2>
          <LineBadge status={line.status} />
        </div>
        {line.bank_name ? (
          <dl className="kv">
            <dt>To</dt>
            <dd>{line.holder}</dd>
            <dt>Bank</dt>
            <dd>
              {line.bank_name} {line.account_hint} · {countryName(line.country)}
            </dd>
            {line.fiat_amount ? (
              <>
                <dt>Amount</dt>
                <dd className="mono">{fiat(line.fiat_amount, line.fiat_currency)}</dd>
              </>
            ) : null}
          </dl>
        ) : null}
        {line.wallet ? (
          <dl className="kv">
            <dt>Wallet</dt>
            <dd className="mono small">{short(line.wallet, 8)}</dd>
          </dl>
        ) : null}
        <StatusText status={line.status} runStatus={run.status} deadline={run.claim_deadline} />
        {line.stellar_tx ? (
          <p className="small">
            Stellar transaction:{" "}
            <a className="mono" href={txUrl(line.stellar_tx)}>
              {short(line.stellar_tx, 6)}
            </a>
          </p>
        ) : null}
        {line.status === "claimable" && line.claimable_id ? (
          <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
            <div className="divider" style={{ margin: "4px 0" }} />
            <h3>How to collect it</h3>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                In your wallet, add the USDC asset (issuer{" "}
                <span className="mono">{short(net.usdc.getIssuer(), 6)}</span>) if it is not there
                yet. Stellar only delivers USDC to an account that holds it.
              </li>
              <li>
                Claim the pending balance. Wallets that list claimable balances show it; any Stellar
                tool that builds a &quot;claim claimable balance&quot; operation works with this ID:
              </li>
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
              bankEnabled={gaian() !== null}
              current={line.bank_name ? "bank" : line.wallet ? "wallet" : null}
            />
          </>
        ) : null}
      </div>
      {editable ? (
        <p className="small faint" style={{ marginTop: 16 }}>
          Keep this link private: anyone with it can choose where this payout goes until it is paid.
        </p>
      ) : null}
    </div>
  );
}

function StatusText({
  status,
  runStatus,
  deadline,
}: {
  status: string;
  runStatus: string;
  deadline: string;
}) {
  const waitingForApproval = runStatus === "awaiting";
  const map: Record<string, string> = {
    waiting: "Add where you want to be paid.",
    confirmed: waitingForApproval
      ? "Your bank is confirmed. You will be paid as soon as the organisers have signed."
      : "Your bank is confirmed. Paying now.",
    wallet: waitingForApproval
      ? "Your wallet is confirmed. The money becomes claimable once the organisers have signed."
      : "Your wallet is confirmed. Making it claimable now.",
    paying: "Sending to your bank now.",
    processing: "Sent. Waiting for the bank transfer to finish.",
    paid: "Paid to your bank.",
    claimable: `Ready to claim in your Stellar wallet until ${time(deadline)}. After that it returns to the organiser.`,
    failed:
      "This payout needs attention. You can check your details and try again, or the organiser will.",
    returned: "This payout was not claimed in time and went back to the organiser.",
  };
  if (runStatus === "expired")
    return (
      <p className="error">The organisers did not approve this run in time. Nothing was paid.</p>
    );
  return <p className="muted">{map[status]}</p>;
}
