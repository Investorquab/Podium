"use client";

import jsQR from "jsqr";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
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

async function decodeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read the image");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  if (!code?.data)
    throw new Error("No QR code found in that image. Try a sharper screenshot of just the QR.");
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
        <div className="row" role="tablist" aria-label="Where to be paid">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "bank"}
            className={`btn btn-small ${mode === "bank" ? "" : "btn-quiet"}`}
            onClick={() => setMode("bank")}
          >
            My bank (QR)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "wallet"}
            className={`btn btn-small ${mode === "wallet" ? "" : "btn-quiet"}`}
            onClick={() => setMode("wallet")}
          >
            Stellar wallet
          </button>
        </div>
      ) : (
        <h3>Stellar wallet</h3>
      )}
      {current ? (
        <p className="small muted">You can still change your details until the payout is sent.</p>
      ) : null}

      {mode === "bank" ? (
        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          <p className="small muted">
            Open your bank app, find &ldquo;Receive&rdquo; or &ldquo;My QR&rdquo;, and upload a
            screenshot of it. Works with VietQR, Pix, QR Ph and the other local QR systems Gaian
            supports.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            aria-label="Upload your bank's receive QR"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                await check(await decodeImage(f));
              } catch (x) {
                setErr(x instanceof Error ? x.message : String(x));
              }
            }}
          />
          <details>
            <summary className="small">Paste the QR text instead</summary>
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="mono"
                value={qr}
                onChange={(e) => setQr(e.target.value)}
                placeholder="000201…"
                aria-label="QR text"
              />
              <button
                type="button"
                className="btn btn-quiet btn-small"
                disabled={busy || qr.length < 20}
                onClick={() => check(qr)}
              >
                Check
              </button>
            </div>
            <button
              type="button"
              className="link-btn small"
              style={{ marginTop: 8 }}
              onClick={() => check(SANDBOX_VIETQR)}
            >
              Testing? Use Gaian&apos;s sandbox VietQR
            </button>
          </details>
          {busy && !preview ? <p className="small muted">Reading the QR with Gaian…</p> : null}
          {preview ? (
            <div
              className="card card-pad stack"
              style={{ "--gap": "10px", background: "var(--paper)" } as React.CSSProperties}
            >
              <p className="small muted">This QR pays:</p>
              <p style={{ fontSize: 20, fontWeight: 600 }}>{preview.holder}</p>
              <p>
                {preview.bankName} {preview.accountHint} · {preview.provider}, {preview.country}
              </p>
              <p className="small muted">Only confirm if this is your own account.</p>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => act(`/api/claim/${token}/confirm`, { qr })}
              >
                Yes, pay this account
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="stack" style={{ "--gap": "12px" } as React.CSSProperties}>
          <p className="small muted">
            {bankEnabled ? "For countries Gaian doesn't pay into yet. " : ""}The USDC is held for
            you on Stellar; claim it from any wallet (add a USDC trustline first) before the
            deadline.
          </p>
          <label htmlFor="wallet">Your Stellar address</label>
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
            {busy ? "Saving…" : "Use this wallet"}
          </button>
          {wallet && (wallet.length !== 56 || !wallet.startsWith("G")) ? (
            <p className="field-help">
              A Stellar address starts with G and has 56 characters; this one has {wallet.length}.
            </p>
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
