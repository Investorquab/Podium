"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useTransition } from "react";
import { type Dict, LANG_COOKIE, LANGS, type Lang } from "./index";

/** Only what the interactive parts of the site need is sent to the browser. */
export type ClientDict = Pick<
  Dict,
  "claimForm" | "sign" | "copy" | "action" | "newTreasury" | "runEditor"
>;

const Ctx = createContext<{ lang: Lang; t: ClientDict } | null>(null);

export function I18nProvider({
  lang,
  t,
  children,
}: {
  lang: Lang;
  t: ClientDict;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={{ lang, t }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}

export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      className="lang-switch"
      aria-label={label}
      title={label}
      value={lang}
      disabled={pending}
      onChange={(e) => {
        // biome-ignore lint/suspicious/noDocumentCookie: a plain preference cookie, read on the server
        document.cookie = `${LANG_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
        start(() => router.refresh());
      }}
    >
      {LANGS.map((l) => (
        <option key={l.code} value={l.code} lang={l.code}>
          {l.label}
        </option>
      ))}
    </select>
  );
}
