"use client";

import { buildTreasurySetup, checkRule, proveTreasury, TESTNET } from "@podium/core";
import { requestAccess } from "@stellar/freighter-api";
import { Horizon, Keypair, StrKey } from "@stellar/stellar-sdk";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";

interface Row {
  id: number;
  role: string;
  name: string;
  key: string;
  weight: number;
}

const START: Row[] = [
  { id: 1, role: "CEO", name: "", key: "", weight: 1 },
  { id: 2, role: "Admin", name: "", key: "", weight: 1 },
  { id: 3, role: "Finance", name: "", key: "", weight: 1 },
];
let nextId = 4;

export function NewTreasury() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>(START);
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
  if (name.trim().length < 2) missing.push("Name the organisation.");
  for (const [i, r] of rows.entries()) {
    const who = r.role.trim() || `Signer ${i + 1}`;
    if (!r.key) missing.push(`${who}: paste their wallet's public key, or use From Freighter.`);
    else if (!StrKey.isValidEd25519PublicKey(r.key))
      missing.push(
        `${who}: that key does not check out (G…, 56 characters; you have ${r.key.length}).`,
      );
  }

  async function fillFromFreighter(i: number) {
    setErr(null);
    const a = await requestAccess();
    if (a.error || !a.address) setErr("Freighter is not available or access was refused");
    else set(i, { key: a.address });
  }

  async function create() {
    setErr(null);
    try {
      if (!check.ok) throw new Error(check.errors.join("; "));
      const kp = Keypair.random();
      setStep("Creating the treasury account on testnet…");
      const fb = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
      if (!fb.ok) throw new Error("Testnet friendbot did not fund the account; try again");
      setStep("Adding the signers and switching the setup key off…");
      const server = new Horizon.Server(TESTNET.horizonUrl);
      const tx = buildTreasurySetup(await server.loadAccount(kp.publicKey()), {
        rule,
        net: TESTNET,
        buyTestUsdc: Number(testUsdc) > 0 ? testUsdc : undefined,
      });
      tx.sign(kp);
      await server.submitTransaction(tx);
      setStep("Registering the treasury with Podium…");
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
          ? `Stellar refused the setup: ${JSON.stringify(codes)}`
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
        <h2>Your treasury is live</h2>
        <p>
          Account <span className="mono small">{done.treasury}</span> now needs {threshold} of{" "}
          {rows.length} signatures to move money. Its setup key is switched off.
        </p>
        <div className="warn">
          <strong>Save your admin link.</strong> It is the only way to manage this organisation, and
          it is shown once:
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
            Copy admin link
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => router.push(done.adminUrl.replace(location.origin, ""))}
          >
            Open the organisation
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
        <label htmlFor="org">Organisation</label>
        <input
          id="org"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Build Your Bridge 2026"
          required
          minLength={2}
          maxLength={80}
        />
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
        <legend style={{ fontWeight: 600, marginBottom: 8 }}>Signers</legend>
        <div className="signer-top edit-head small muted" aria-hidden="true">
          <span>Role</span>
          <span>Name</span>
          <span>Weight</span>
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
                aria-label="Role"
                value={r.role}
                onChange={(e) => set(i, { role: e.target.value })}
                placeholder="Role"
              />
              <input
                aria-label="Name"
                className="signer-name"
                value={r.name}
                onChange={(e) => set(i, { name: e.target.value })}
                placeholder="Name (shown on signatures)"
              />
              <select
                aria-label="Weight"
                value={r.weight}
                onChange={(e) => set(i, { weight: Number(e.target.value) })}
              >
                {[1, 2, 3].map((w) => (
                  <option key={w} value={w}>
                    {w === 1 ? "1 vote" : `${w} votes`}
                  </option>
                ))}
              </select>
            </div>
            <div className="signer-key">
              <input
                aria-label={`${r.role} public key`}
                className="mono"
                value={r.key}
                onChange={(e) => set(i, { key: e.target.value.trim() })}
                placeholder="G… public key of their wallet"
              />
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => fillFromFreighter(i)}
              >
                From Freighter
              </button>
              {rows.length > 2 ? (
                <button
                  type="button"
                  className="link-btn small"
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  Remove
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
            setRows([...rows, { id: nextId++, role: "Signer", name: "", key: "", weight: 1 }])
          }
        >
          Add a signer
        </button>
      </fieldset>
      <div className="row">
        <div style={{ maxWidth: 220 }}>
          <label htmlFor="th">Signatures needed to pay</label>
          <select id="th" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))}>
            {Array.from({ length: total }, (_, k) => k + 1).map((t) => (
              <option key={t} value={t}>
                {t} of {total}
              </option>
            ))}
          </select>
        </div>
        <div style={{ maxWidth: 220 }}>
          <label htmlFor="usdc">Test USDC to start with</label>
          <input
            id="usdc"
            className="mono"
            value={testUsdc}
            onChange={(e) => setTestUsdc(e.target.value)}
            inputMode="decimal"
          />
        </div>
      </div>
      <p className="field-help">
        Testnet only: the test USDC is bought on the Stellar DEX with the account&apos;s free test
        XLM.
      </p>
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
          Create treasury
        </button>
      </div>
    </form>
  );
}
