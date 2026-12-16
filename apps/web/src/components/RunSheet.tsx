import { LineBadge } from "@/components/Status";
import { countryName, fiat, short, time, usd } from "@/lib/format";
import type { Approval, Line, Run, SignerRow } from "@/lib/podium";

export function RunSheet({
  orgName,
  run,
  lines,
  signers,
  approvals,
  threshold,
  showDetails = true,
}: {
  orgName: string;
  run: Run;
  lines: Line[];
  signers: SignerRow[];
  approvals: Approval[];
  threshold: number;
  showDetails?: boolean;
}) {
  return (
    <section className="card" aria-labelledby="sheet-title">
      <div className="sheet-head">
        <h2 id="sheet-title">
          {orgName} · {run.title}
        </h2>
        <span className="small muted">Run {run.number}</span>
      </div>
      <ul className="lines">
        {lines.map((l) => (
          <li className="line" key={l.id}>
            <span className="cc">
              <LineMark line={l} />
            </span>
            <div className="who">
              <div className="name">
                {l.name}
                {l.team ? <span className="muted small"> · {l.team}</span> : null}
              </div>
              {showDetails ? <div className="sub">{lineDetail(l)}</div> : null}
            </div>
            <div className="amt">
              {usd(l.amount)} USDC
              {l.fiat_amount ? (
                <span className="fiat">{fiat(l.fiat_amount, l.fiat_currency)}</span>
              ) : null}
            </div>
            <LineBadge status={l.status} />
          </li>
        ))}
      </ul>
      <div className="total">
        <span>Total approved</span>
        <span className="mono">{usd(run.total)} USDC</span>
      </div>
      <SignatureStrip signers={signers} approvals={approvals} threshold={threshold} />
    </section>
  );
}

/** Country code for a bank line, a wallet mark for a wallet line, an empty ring otherwise. */
function LineMark({ line }: { line: Line }) {
  if (line.country)
    return (
      <abbr title={countryName(line.country)} style={{ textDecoration: "none" }}>
        {line.country}
      </abbr>
    );
  if (line.wallet)
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label="Stellar wallet">
        <rect x="2" y="4.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" />
        <path d="M11 9.5h5" stroke="currentColor" />
        <circle cx="12.5" cy="9.5" r="0.9" fill="currentColor" />
      </svg>
    );
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label="No details yet">
      <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeDasharray="2 2" />
    </svg>
  );
}

function lineDetail(l: Line): string {
  if (l.bank_name) return `${l.holder ?? ""} · ${l.bank_name} ${l.account_hint ?? ""}`.trim();
  if (l.wallet) return `Stellar wallet ${short(l.wallet)}`;
  if (l.status === "returned") return "Not claimed; returned to the treasury";
  return "Has not added payout details yet";
}

export function SignatureStrip({
  signers,
  approvals,
  threshold,
}: {
  signers: SignerRow[];
  approvals: Approval[];
  threshold: number;
}) {
  const signed = new Map(
    approvals.filter((a) => a.signed_xdr).map((a) => [a.signer, a.created_at]),
  );
  const weight = signers.reduce((acc, s) => acc + (signed.has(s.public_key) ? s.weight : 0), 0);
  const done = weight >= threshold;
  const count = `${signed.size} of ${signers.length} signers have signed; ${threshold} needed`;
  return (
    <div>
      <fieldset className="sigs" style={{ border: 0, margin: 0, minWidth: 0 }}>
        <legend className="sr-only">{count}</legend>
        {signers.map((s) => {
          const at = signed.get(s.public_key);
          return (
            <div className="sig" key={s.public_key}>
              <div className={`ink ${at ? "signed" : "empty"}`}>{at ? signatureName(s) : ""}</div>
              <div className="label">
                {s.role} · {at ? `signed ${time(at)}` : done ? "not needed" : "not signed"}
              </div>
            </div>
          );
        })}
      </fieldset>
      <p className="small muted sig-count" aria-hidden="true">
        {count}
      </p>
    </div>
  );
}

function signatureName(s: SignerRow): string {
  if (!s.name) return s.role;
  const parts = s.name.split(/\s+/);
  return parts.length > 1 ? `${parts[0]?.[0]}. ${parts.slice(1).join(" ")}` : s.name;
}
