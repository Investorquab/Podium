"use client";

import { buildTreasurySetup, checkRule, proveTreasury, TESTNET } from "@podium/core";
import { requestAccess } from "@stellar/freighter-api";
import { Horizon, Keypair, StrKey } from "@stellar/stellar-sdk";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { f, rich } from "@/i18n";
import { useI18n } from "@/i18n/client";
import { post } from "@/lib/client";

interface Row {
  id: number;
  role: string;
  name: string;
  key: string;
  weight: number;
}

let nextId = 4;

export function NewTreasury() {
  const router = useRouter();
  const t = useI18n().t.newTreasury;
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>(() =>
    t.roles.map((role, i) => ({ id: i + 1, role, name: "", key: "", weight: 1 })),
  );
  const [threshold, setThreshold] = useState(2);
  const [testUsdc, setTestUsdc] = useState("50");
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; adminUrl: string; treasury: string } | null>(null);

  const set = (i: number, patch: Partial<Row>) =>
    setRows(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  const total = rows.reduce((a, r) => a + r.weight, 0);
  const rule = {
    signers: rows.map((r) => ({ publicKey: r.key, weight: r.weight, role: r.role })),
    threshold,
  };
  const check = checkRule(rule);
  const keysOk = rows.every((r) => StrKey.isValidEd25519PublicKey(r.key));
  // Say what is missing instead of leaving a greyed-out button.
  const missing: string[] = [];
  if (name.trim().length < 2) missing.push(t.missingName);
  for (const [i, r] of rows.entries()) {
    const who = r.role.trim() || f(t.signerN, { n: i + 1 });
    if (!r.key) missing.push(f(t.missingKey, { who }));
    else if (!StrKey.isValidEd25519PublicKey(r.key))
      missing.push(f(t.badKey, { who, n: r.key.length }));
  }

  async function fillFromFreighter(i: number) {
    setErr(null);
    const a = await requestAccess();
    if (a.error || !a.address) setErr(t.noFreighter);
    else set(i, { key: a.address });
  }

  async function create() {
    setErr(null);
    try {
      if (!check.ok) throw new Error(check.errors.join("; "));
      const kp = Keypair.random();
      setStep(t.creating);
      const fb = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
      if (!fb.ok) throw new Error(t.friendbot);
      setStep(t.addingSigners);
      const server = new Horizon.Server(TESTNET.horizonUrl);
      const tx = buildTreasurySetup(await server.loadAccount(kp.publicKey()), {
        rule,
        net: TESTNET,
        buyTestUsdc: Number(testUsdc) > 0 ? testUsdc : undefined,
      });
      tx.sign(kp);
      await server.submitTransaction(tx);
      setStep(t.registering);
      const r = await post<{ id: string; adminToken: string }>("/api/orgs", {
        name,
        treasury: kp.publicKey(),
        threshold,
        proof: proveTreasury(kp, name),
        signers: rows.map((x) => ({
          publicKey: x.key,
          weight: x.weight,
          role: x.role,
          name: x.name || undefined,
        })),
      });
      setDone({
        id: r.id,
        adminUrl: `${location.origin}/o/${r.id}/enter?k=${r.adminToken}`,
        treasury: kp.publicKey(),
      });
      setStep(null);
    } catch (e) {
      const codes = (e as { response?: { data?: { extras?: { result_codes?: unknown } } } })
        .response?.data?.extras?.result_codes;
      setErr(
        codes
          ? f(t.refused, { codes: JSON.stringify(codes) })
          : e instanceof Error
            ? e.message
            : String(e),
      );
      setStep(null);
    }
  }

  if (done) {
    return (
      <div className="card card-pad stack">
        <h2>{t.live}</h2>
        <p>
          {rich(t.liveBody, {
            account: <span className="mono small">{done.treasury}</span>,
            threshold,
            total: rows.length,
          })}
        </p>
        <div className="warn">
          <strong>{t.save}</strong> {t.saveBody}
          <div className="mono small" style={{ marginTop: 8, overflowWrap: "anywhere" }}>
            {done.adminUrl}
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => navigator.clipboard.writeText(done.adminUrl)}
          >
            {t.copyAdmin}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => router.push(done.adminUrl.replace(location.origin, ""))}
          >
            {t.openOrg}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="card card-pad stack"
      style={{ "--gap": "20px" } as React.CSSProperties}
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <div>
        <label htmlFor="org">{t.org}</label>
        <input
          id="org"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.orgPlaceholder}
          required
          minLength={2}
          maxLength={80}
        />
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
        <legend style={{ fontWeight: 600, marginBottom: 8 }}>{t.signers}</legend>
        <div className="signer-top edit-head small muted" aria-hidden="true">
          <span>{t.role}</span>
          <span>{t.name}</span>
          <span>{t.weight}</span>
        </div>
        {rows.map((r, i) => (
          <div
            key={r.id}
            className="stack"
            style={
              {
                "--gap": "6px",
                paddingBottom: 12,
                borderBottom: "1px solid var(--rule)",
              } as React.CSSProperties
            }
          >
            <div className="signer-top">
              <input
                aria-label={t.role}
                value={r.role}
                onChange={(e) => set(i, { role: e.target.value })}
                placeholder={t.role}
              />
              <input
                aria-label={t.name}
                className="signer-name"
                value={r.name}
                onChange={(e) => set(i, { name: e.target.value })}
                placeholder={t.namePlaceholder}
              />
              <select
                aria-label={t.weight}
                value={r.weight}
                onChange={(e) => set(i, { weight: Number(e.target.value) })}
              >
                {[1, 2, 3].map((w) => (
                  <option key={w} value={w}>
                    {w === 1 ? t.vote1 : f(t.votes, { n: w })}
                  </option>
                ))}
              </select>
            </div>
            <div className="signer-key">
              <input
                aria-label={f(t.keyLabel, { role: r.role })}
                className="mono"
                value={r.key}
                onChange={(e) => set(i, { key: e.target.value.trim() })}
                placeholder={t.keyPlaceholder}
              />
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => fillFromFreighter(i)}
              >
                {t.fromFreighter}
              </button>
              {rows.length > 2 ? (
                <button
                  type="button"
                  className="link-btn small"
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  {t.remove}
                </button>
              ) : null}
            </div>
          </div>
        ))}
        <button
          type="button"
          className="link-btn small"
          style={{ alignSelf: "start" }}
          onClick={() =>
            setRows([...rows, { id: nextId++, role: t.newRole, name: "", key: "", weight: 1 }])
          }
        >
          {t.addSigner}
        </button>
      </fieldset>
      <div className="row">
        <div style={{ maxWidth: 220 }}>
          <label htmlFor="th">{t.threshold}</label>
          <select id="th" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))}>
            {Array.from({ length: total }, (_, k) => k + 1).map((n) => (
              <option key={n} value={n}>
                {f(t.nOf, { t: n, total })}
              </option>
            ))}
          </select>
        </div>
        <div style={{ maxWidth: 220 }}>
          <label htmlFor="usdc">{t.testUsdc}</label>
          <input
            id="usdc"
            className="mono"
            value={testUsdc}
            onChange={(e) => setTestUsdc(e.target.value)}
            inputMode="decimal"
          />
        </div>
      </div>
      <p className="field-help">{t.testUsdcHelp}</p>
      {keysOk && !check.ok ? <p className="error">{check.errors.join(". ")}.</p> : null}
      {!step && missing.length ? (
        <ul className="field-help" style={{ margin: 0, paddingLeft: 18 }}>
          {missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      {step ? <p className="notice">{step}</p> : null}
      {err ? (
        <p className="error" role="alert">
          {err}
        </p>
      ) : null}
      <div>
        <button
          type="submit"
          className="btn"
          disabled={!!step || !keysOk || !check.ok || name.trim().length < 2}
        >
          {t.create}
        </button>
      </div>
    </form>
  );
}
