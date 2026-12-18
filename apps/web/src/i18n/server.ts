import "server-only";
import { cookies, headers } from "next/headers";
import { en } from "./en";
import { es } from "./es";
import { type Dict, LANG_COOKIE, type Lang, pickLang } from "./index";
import { pt } from "./pt";
import { vi } from "./vi";

export const DICTS: Record<Lang, Dict> = { en, vi, pt, es };

/** The visitor's language: their saved choice, else their browser's, else English. */
export async function getI18n(): Promise<{ lang: Lang; t: Dict }> {
  const [c, h] = await Promise.all([cookies(), headers()]);
  const lang = pickLang(c.get(LANG_COOKIE)?.value, h.get("accept-language"));
  return { lang, t: DICTS[lang] };
}
