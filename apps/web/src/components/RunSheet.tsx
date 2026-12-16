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
            <span className="cc" title={l.wallet ? "Stellar wallet" : countryName(l.country)}>
              {l.country ?? (l.wallet ? "G…" : "··")}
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
  return (
    <div>
      <fieldset className="sigs" style={{ border: 0, margin: 0, minWidth: 0 }}>
        <legend className="sr-only">{`Signatures: ${weight} of ${threshold} needed`}</legend>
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
    </div>
  );
}

function signatureName(s: SignerRow): string {
  if (!s.name) return s.role;
  const parts = s.name.split(/\s+/);
  return parts.length > 1 ? `${parts[0]?.[0]}. ${parts.slice(1).join(" ")}` : s.name;
}
