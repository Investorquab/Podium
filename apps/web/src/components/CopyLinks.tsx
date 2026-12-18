"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";

export function CopyLinks({ links }: { links: { name: string; url: string }[] }) {
  const t = useI18n().t.copy;
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
      {links.map((l) => (
        <div key={l.url} className="spread small">
          <span>{l.name}</span>
          <button type="button" className="link-btn" onClick={() => copy(l.url, l.url)}>
            {copied === l.url ? t.copied : t.one}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn btn-quiet btn-small"
        onClick={() => copy("all", links.map((l) => `${l.name}: ${l.url}`).join("\n"))}
      >
        {copied === "all" ? t.copied : t.all}
      </button>
    </div>
  );
}
