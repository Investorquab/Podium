import { LineBadge } from "@/components/Status";
import { type Dict, f, type Lang, lineName } from "@/i18n";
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
  t,
  lang,
}: {
  orgName: string;
  run: Run;
  lines: Line[];
  signers: SignerRow[];
  approvals: Approval[];
  threshold: number;
  showDetails?: boolean;
  t: Dict;
  lang: Lang;
}) {
  return (
    <section className="card" aria-labelledby="sheet-title">
      <div className="sheet-head">
        <h2 id="sheet-title">
          {orgName} · {run.title}
        </h2>
        <span className="small muted">{f(t.sheet.run, { n: run.number })}</span>
      </div>
      <ul className="lines">
        {lines.map((l) => (
          <li className="line" key={l.id}>
            <span className="cc">
              <LineMark line={l} t={t} lang={lang} />
            </span>
            <div className="who">
              <div className="name">
                {lineName(l.name, t)}
                {l.team ? <span className="muted small"> · {l.team}</span> : null}
              </div>
              {showDetails ? <div className="sub">{lineDetail(l, t)}</div> : null}
            </div>
            <div className="amt">
              {usd(l.amount)} USDC
              {l.fiat_amount ? (
                <span className="fiat">{fiat(l.fiat_amount, l.fiat_currency, lang)}</span>
              ) : null}
            </div>
            <LineBadge status={l.status} t={t.status} />
          </li>
        ))}
      </ul>
      <div className="total">
        <span>{t.sheet.totalApproved}</span>
        <span className="mono">{usd(run.total)} USDC</span>
      </div>
      <SignatureStrip
        signers={signers}
        approvals={approvals}
        threshold={threshold}
        t={t}
        lang={lang}
      />
    </section>
  );
}

/** Country code for a bank line, a wallet mark for a wallet line, an empty ring otherwise. */
function LineMark({ line, t, lang }: { line: Line; t: Dict; lang: Lang }) {
  if (line.country)
    return (
      <abbr title={countryName(line.country, lang)} style={{ textDecoration: "none" }}>
        {line.country}
      </abbr>
    );
  if (line.wallet)
    return (
      <svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label={t.sheet.walletMark}>
        <rect x="2" y="4.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" />
        <path d="M11 9.5h5" stroke="currentColor" />
        <circle cx="12.5" cy="9.5" r="0.9" fill="currentColor" />
      </svg>
    );
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label={t.sheet.noDetailsMark}>
      <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeDasharray="2 2" />
    </svg>
  );
}

function lineDetail(l: Line, t: Dict): string {
  if (l.bank_name) return `${l.holder ?? ""} · ${l.bank_name} ${l.account_hint ?? ""}`.trim();
  if (l.wallet) return f(t.sheet.wallet, { key: short(l.wallet) });
  if (l.status === "returned") return t.sheet.returned;
  return t.sheet.noDetails;
}

export function SignatureStrip({
  signers,
  approvals,
  threshold,
  t,
  lang,
}: {
  signers: SignerRow[];
  approvals: Approval[];
  threshold: number;
  t: Dict;
  lang: Lang;
}) {
  const signed = new Map(
    approvals.filter((a) => a.signed_xdr).map((a) => [a.signer, a.created_at]),
  );
  const weight = signers.reduce((acc, s) => acc + (signed.has(s.public_key) ? s.weight : 0), 0);
  const done = weight >= threshold;
  const count = f(t.sheet.count, {
    signed: signed.size,
    total: signers.length,
    needed: threshold,
  });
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
                {s.role} ·{" "}
                {at
                  ? f(t.sheet.signedAt, { time: time(at, lang) })
                  : done
                    ? t.sheet.notNeeded
                    : t.sheet.notSigned}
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
