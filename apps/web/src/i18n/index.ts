import { createElement, Fragment, type ReactNode } from "react";
import type { en } from "./en";

/** Every language's dictionary has the same shape as the English one, with strings anywhere. */
type DeepString<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? DeepString<U>[]
    : { [K in keyof T]: DeepString<T[K]> };
export type Dict = DeepString<typeof en>;

export const LANGS = [
  { code: "en", label: "English", locale: "en-GB" },
  { code: "vi", label: "Tiếng Việt", locale: "vi-VN" },
  { code: "pt", label: "Português", locale: "pt-BR" },
  { code: "es", label: "Español", locale: "es-ES" },
] as const;
export type Lang = (typeof LANGS)[number]["code"];

export const LANG_COOKIE = "lang";

export function isLang(v: unknown): v is Lang {
  return LANGS.some((l) => l.code === v);
}

export function localeOf(lang: Lang): string {
  return LANGS.find((l) => l.code === lang)?.locale ?? "en-GB";
}

/** The saved choice first, then the browser's preferred languages in order, then English. */
export function pickLang(cookie: string | undefined, acceptLanguage: string | null): Lang {
  if (isLang(cookie)) return cookie;
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { base: tag.toLowerCase().split("-")[0], q: q ? Number(q.split("=")[1]) : 1 };
    })
    .filter((x) => x.base && !Number.isNaN(x.q) && x.q > 0)
    .sort((a, b) => b.q - a.q);
  for (const w of wanted) if (isLang(w.base)) return w.base;
  return "en";
}

/** The demo's own line for the judge is stored in English; show it in the reader's language. */
export const DEMO_JUDGE = "You, the judge";
export function lineName(name: string, t: { sheet: { judge: string } }): string {
  return name === DEMO_JUDGE ? t.sheet.judge : name;
}

/** Fill `{name}` placeholders with values. */
export function f(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Fill `{name}` placeholders with text or elements, for sentences that hold a link or a styled number. */
export function rich(template: string, vars: Record<string, ReactNode>): ReactNode {
  return template.split(/(\{\w+\})/).map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part);
    const node = m && (m[1] as string) in vars ? vars[m[1] as string] : part;
    return createElement(Fragment, { key: i }, node);
  });
}
