"use client";

import jsQR from "jsqr";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { f } from "@/i18n";
import { useI18n } from "@/i18n/client";
import { post } from "@/lib/client";

interface Preview {
  country: string;
  provider: string;
  bankName: string;
  holder: string;
  accountHint: string;
}

/** Gaian's published sandbox test QR (Vietnam), offered only while testing on testnet. */
const SANDBOX_VIETQR =
  "00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B";

async function decodeImage(file: File, msg: { noQr: string; badImage: string }): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(msg.badImage);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  if (!code?.data) throw new Error(msg.noQr);
  return code.data;
}

export function ClaimForm({
  token,
  bankEnabled,
  current,
}: {
  token: string;
  bankEnabled: boolean;
  current: "bank" | "wallet" | null;
}) {
  const router = useRouter();
  const t = useI18n().t.claimForm;
  const [mode, setMode] = useState<"bank" | "wallet">(bankEnabled ? "bank" : "wallet");
  const [qr, setQr] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [wallet, setWallet] = useState("");
  const [sending, setBusy] = useState(false);
  // Stay busy until the refreshed page shows the new state, not just until the request ends.
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function check(text: string) {
    setErr(null);
    setPreview(null);
    setBusy(true);
    try {
      setQr(text);
      setPreview(await post<Preview>(`/api/claim/${token}/preview`, { qr: text }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function act(url: string, body: unknown) {
    setErr(null);
    setBusy(true);
    try {
      await post(url, body);
      setPreview(null);
      startRefresh(() => router.refresh());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {bankEnabled ? (
        <div className="row" role="tablist" aria-label={t.where}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "bank"}
            className={`btn btn-small ${mode === "bank" ? "" : "btn-quiet"}`}
            onClick={() => setMode("bank")}
          >
            {t.myBank}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "wallet"}
            className={`btn btn-small ${mode === "wallet" ? "" : "btn-quiet"}`}
            onClick={() => setMode("wallet")}
          >
            {t.wallet}
          </button>
        </div>
      ) : (
        <h3>{t.wallet}</h3>
      )}
      {current ? <p className="small muted">{t.canChange}</p> : null}

      {mode === "bank" ? (
        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          <p className="small muted">{t.bankHelp}</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            aria-label={t.upload}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                await check(await decodeImage(file, t));
              } catch (x) {
                setErr(x instanceof Error ? x.message : String(x));
              }
            }}
          />
          <details>
            <summary className="small">{t.paste}</summary>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="mono"
                value={qr}
                onChange={(e) => setQr(e.target.value)}
                placeholder="000201…"
                aria-label={t.qrText}
              />
              <button
                type="button"
                className="btn btn-quiet btn-small"
                disabled={busy || qr.length < 20}
                onClick={() => check(qr)}
              >
                {t.check}
              </button>
            </div>
            <button
              type="button"
              className="link-btn small"
              style={{ marginTop: 8 }}
              onClick={() => check(SANDBOX_VIETQR)}
            >
              {t.sandbox}
            </button>
          </details>
          {busy && !preview ? <p className="small muted">{t.reading}</p> : null}
          {preview ? (
            <div
              className="card card-pad stack"
              style={{ "--gap": "10px", background: "var(--paper)" } as React.CSSProperties}
            >
              <p className="small muted">{t.pays}</p>
              <p style={{ fontSize: 20, fontWeight: 600 }}>{preview.holder}</p>
              <p>
                {preview.bankName} {preview.accountHint} · {preview.provider}, {preview.country}
              </p>
              <p className="small muted">{t.onlyOwn}</p>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => act(`/api/claim/${token}/confirm`, { qr })}
              >
                {t.payThis}
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          <p className="small muted">
            {bankEnabled ? `${t.walletNoBank} ` : ""}
            {t.walletHelp}
          </p>
          <label htmlFor="wallet">{t.address}</label>
          <input
            id="wallet"
            className="mono"
            value={wallet}
            onChange={(e) => setWallet(e.target.value.trim())}
            placeholder="G…"
          />
          <button
            type="button"
            className="btn"
            disabled={busy || wallet.length !== 56 || !wallet.startsWith("G")}
            onClick={() => act(`/api/claim/${token}/wallet`, { address: wallet })}
          >
            {busy ? t.saving : t.useWallet}
          </button>
          {wallet && (wallet.length !== 56 || !wallet.startsWith("G")) ? (
            <p className="field-help">{f(t.addressHelp, { n: wallet.length })}</p>
          ) : null}
        </div>
      )}
      {err ? (
        <p className="error" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
