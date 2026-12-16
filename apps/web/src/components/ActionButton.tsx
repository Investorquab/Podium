"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { post } from "@/lib/client";

export function ActionButton({
  url,
  body,
  label,
  busyLabel,
  quiet,
  confirm,
  done,
}: {
  url: string;
  body?: unknown;
  label: string;
  busyLabel?: string;
  quiet?: boolean;
  confirm?: string;
  done?: (r: Record<string, unknown>) => string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
      <button
        type="button"
        className={`btn ${quiet ? "btn-quiet" : ""}`}
        disabled={busy}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setErr(null);
          try {
            const r = await post(url, body);
            if (done) setMsg(done(r));
            router.refresh();
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (busyLabel ?? "Working…") : label}
      </button>
      {msg ? <p className="small muted">{msg}</p> : null}
      {err ? (
        <p className="error small" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
