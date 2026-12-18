import { type Lang, localeOf } from "@/i18n";

export function usd(amount: string | number): string {
  const n = typeof amount === "number" ? amount : Number(amount);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fiat(
  amount: string | number | null,
  currency: string | null,
  lang: Lang = "en",
): string {
  if (amount === null || !currency) return "";
  const n = Number(amount);
  const digits = ["VND", "IDR", "COP"].includes(currency) ? 0 : 2;
  return `${n.toLocaleString(lang === "en" ? "en-US" : localeOf(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
}

export function short(key: string | null | undefined, n = 4): string {
  if (!key) return "";
  return `${key.slice(0, n)}…${key.slice(-n)}`;
}

export function time(iso: string | Date, lang: Lang = "en"): string {
  const d = new Date(iso);
  return `${d.toLocaleString(localeOf(lang), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })} UTC`;
}

export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const txUrl = (h: string) => `${EXPLORER}/tx/${h}`;
export const accountUrl = (a: string) => `${EXPLORER}/account/${a}`;

const FLAGS: Record<string, string> = {
  VN: "Vietnam",
  BR: "Brazil",
  PH: "Philippines",
  AR: "Argentina",
  PE: "Peru",
  TH: "Thailand",
  ID: "Indonesia",
  CO: "Colombia",
};
export function countryName(cc: string | null, lang: Lang = "en"): string {
  if (!cc) return "";
  if (lang === "en") return FLAGS[cc] ?? cc;
  try {
    return new Intl.DisplayNames([localeOf(lang)], { type: "region" }).of(cc) ?? cc;
  } catch {
    return cc;
  }
}
