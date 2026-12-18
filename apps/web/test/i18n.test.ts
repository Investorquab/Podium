import { describe, expect, it } from "vitest";
import { f, pickLang } from "@/i18n";
import { en } from "@/i18n/en";
import { DICTS } from "@/i18n/server";
import { countryName, fiat, time } from "@/lib/format";

/** Every string in a dictionary, keyed by its path. */
function flatten(o: unknown, path = ""): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof o === "string") out.set(path, o);
  else if (o && typeof o === "object")
    for (const [k, v] of Object.entries(o))
      for (const e of flatten(v, `${path}.${k}`)) out.set(...e);
  return out;
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("language choice", () => {
  it("uses the saved choice first", () => {
    expect(pickLang("vi", "pt-BR,pt;q=0.9")).toBe("vi");
  });
  it("ignores a saved value that is not a language we have", () => {
    expect(pickLang("xx", null)).toBe("en");
    expect(pickLang("<script>", "es")).toBe("es");
  });
  it("follows the browser's preferences in order of weight", () => {
    expect(pickLang(undefined, "pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt");
    expect(pickLang(undefined, "fr-FR,es;q=0.5,vi;q=0.7")).toBe("vi");
    expect(pickLang(undefined, "de, vi;q=0")).toBe("en");
  });
  it("falls back to English", () => {
    expect(pickLang(undefined, null)).toBe("en");
    expect(pickLang(undefined, "fr, de")).toBe("en");
  });
});

describe("dictionaries", () => {
  const base = flatten(en);
  for (const [lang, dict] of Object.entries(DICTS)) {
    it(`${lang} has every English text, with the same placeholders`, () => {
      const d = flatten(dict);
      expect([...d.keys()].sort()).toEqual([...base.keys()].sort());
      for (const [k, v] of base) {
        expect(placeholders(d.get(k) ?? ""), `${lang}${k}`).toEqual(placeholders(v));
        expect((d.get(k) ?? "").trim().length, `${lang}${k} is empty`).toBeGreaterThan(0);
      }
    });
  }
});

describe("formatting", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(f("{a} of {b}", { a: 1, b: "2" })).toBe("1 of 2");
    expect(f("{a} {missing}", { a: "x" })).toBe("x {missing}");
  });
  it("keeps English output as before and localises the rest", () => {
    expect(fiat("20804", "VND")).toBe("20,804 VND");
    expect(fiat("20804", "VND", "vi")).toBe("20.804 VND");
    expect(countryName("VN")).toBe("Vietnam");
    expect(countryName("VN", "es")).toBe("Vietnam");
    expect(countryName("BR", "pt")).toBe("Brasil");
    expect(time("2026-12-18T08:10:00Z")).toBe("18 Dec, 08:10 UTC");
  });
});
