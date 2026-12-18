"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { f } from "@/i18n";
import { useI18n } from "@/i18n/client";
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
  /** Message after success: `{field}` placeholders are filled from the response, as amounts. */
  done?: string;
}) {
  const router = useRouter();
  const t = useI18n().t.action;
  const [sending, setBusy] = useState(false);
  // Stay busy until the refreshed page shows the new state, not just until the request ends.
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;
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
            if (done)
              setMsg(
                f(
                  done,
                  Object.fromEntries(
                    Object.entries(r as Record<string, unknown>).map(([k, v]) => [
                      k,
                      Number.isFinite(Number(v)) ? Number(v).toFixed(2) : String(v),
                    ]),
                  ),
                ),
              );
            startRefresh(() => router.refresh());
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? (busyLabel ?? t.working) : label}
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
