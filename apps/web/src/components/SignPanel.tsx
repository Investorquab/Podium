"use client";

import { requestAccess, signTransaction } from "@stellar/freighter-api";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { f } from "@/i18n";
import { useI18n } from "@/i18n/client";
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
  const t = useI18n().t.sign;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function signWithFreighter() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const access = await requestAccess();
      if (access.error || !access.address) throw new Error(t.noFreighter);
      if (!signers.includes(access.address)) throw new Error(t.notSigner);
      const signed = await signTransaction(xdr, {
        networkPassphrase: TESTNET_PASSPHRASE,
        address: access.address,
      });
      if (signed.error || !signed.signedTxXdr) throw new Error(t.cancelled);
      const r = await post<{ funded: boolean; weight: number; threshold: number }>(
        `/api/runs/${runId}/sign`,
        {
          xdr: signed.signedTxXdr,
        },
      );
      setMsg(r.funded ? t.funded : f(t.partial, { weight: r.weight, threshold: r.threshold }));
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ "--gap": "14px" } as React.CSSProperties}>
      <h3>{t.title}</h3>
      <p className="small muted">{t.body}</p>
      <button type="button" className="btn" onClick={signWithFreighter} disabled={busy}>
        {busy ? t.waiting : t.freighter}
      </button>
      <div className="divider" />
      <p className="small muted">{t.orScan}</p>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="qr-box">
          {/* biome-ignore lint/performance/noImgElement: data URL generated on the server */}
          <img src={qr} alt={t.qrAlt} />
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
          <a href={sep7}>{t.openWallet}</a>
          <button
            type="button"
            className="link-btn"
            onClick={() => navigator.clipboard.writeText(sep7)}
          >
            {t.copyLink}
          </button>
          <span className="faint">{t.sendsBack}</span>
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
