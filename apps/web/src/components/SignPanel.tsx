"use client";

import { requestAccess, signTransaction } from "@stellar/freighter-api";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { post, TESTNET_PASSPHRASE } from "@/lib/client";

export function SignPanel({
  runId,
  xdr,
  sep7,
  qr,
  signers,
}: {
  runId: string;
  xdr: string;
  sep7: string;
  qr: string;
  signers: string[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function signWithFreighter() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const access = await requestAccess();
      if (access.error || !access.address)
        throw new Error("Freighter is not available or access was refused");
      if (!signers.includes(access.address))
        throw new Error("The account open in Freighter is not one of this treasury's signers");
      const signed = await signTransaction(xdr, {
        networkPassphrase: TESTNET_PASSPHRASE,
        address: access.address,
      });
      if (signed.error || !signed.signedTxXdr) throw new Error("Signing was cancelled");
      const r = await post<{ funded: boolean; weight: number; threshold: number }>(
        `/api/runs/${runId}/sign`,
        {
          xdr: signed.signedTxXdr,
        },
      );
      setMsg(
        r.funded
          ? "Signed. The threshold is met and the run is funded."
          : `Signed. ${r.weight} of ${r.threshold} so far.`,
      );
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
      <h3>Approve this run</h3>
      <p className="small muted">
        You sign one payment of the exact total from the treasury to this run&apos;s payout account.
        Nothing moves until enough signers have signed.
      </p>
      <button type="button" className="btn" onClick={signWithFreighter} disabled={busy}>
        {busy ? "Waiting for Freighter…" : "Sign with Freighter"}
      </button>
      <div className="divider" />
      <p className="small muted">Or scan with any SEP-7 wallet (for example LOBSTR):</p>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="qr-box">
          {/* biome-ignore lint/performance/noImgElement: data URL generated on the server */}
          <img src={qr} alt="QR code with the approval request for a Stellar wallet" />
        </div>
        <div
          className="small"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 8,
            flex: 1,
            minWidth: 160,
          }}
        >
          <a href={sep7}>Open in wallet</a>
          <button
            type="button"
            className="link-btn"
            onClick={() => navigator.clipboard.writeText(sep7)}
          >
            Copy approval link
          </button>
          <span className="faint">The wallet sends your signature straight back to Podium.</span>
        </div>
      </div>
      {msg ? <p className="notice">{msg}</p> : null}
      {err ? (
        <p className="error" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
