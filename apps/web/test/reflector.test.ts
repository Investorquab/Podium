import { describe, expect, it } from "vitest";
import { rateReceipt } from "@/lib/rates";
import { rateDifference, reflectorCovers, toUnitsPerUsd } from "@/lib/reflector";

describe("rate receipt", () => {
  it("turns Reflector's USD-per-unit price into units per USD", () => {
    // BRL read from the mainnet FX feed on 2026-12-18: 0.17518619487687 USD per real.
    expect(toUnitsPerUsd(17518619487687n, 14)).toBeCloseTo(5.7082, 3);
  });
  it("refuses a zero price instead of dividing by it", () => {
    expect(() => toUnitsPerUsd(0n, 14)).toThrow();
  });
  it("gives the difference from the market rate in percent", () => {
    expect(rateDifference(5.2, 5.2)).toBe(0);
    expect(rateDifference(5.218, 5.708)).toBeCloseTo(-8.58, 1);
    expect(rateDifference(110, 100)).toBeCloseTo(10, 6);
  });
  it("only asks Reflector for currencies its FX feed lists", () => {
    expect(reflectorCovers("BRL")).toBe(true);
    expect(reflectorCovers("PHP")).toBe(true);
    expect(reflectorCovers("VND")).toBe(false);
    expect(reflectorCovers("THB")).toBe(false);
  });
});

describe("rate receipt from a payout line", () => {
  const line = {
    fiat_amount: "25",
    fiat_currency: "BRL",
    settlement_amount: "4.790935",
    ref_rate: "5.7082",
    ref_at: "2026-12-18T09:20:00Z",
  };
  it("compares Gaian's rate with the recorded market rate", () => {
    const r = rateReceipt(line);
    expect(r?.gaian).toBeCloseTo(5.2182, 3);
    expect(r?.difference).toBeCloseTo(-8.58, 1);
  });
  it("shows Gaian's rate alone when there is no market reference", () => {
    const r = rateReceipt({
      ...line,
      fiat_currency: "VND",
      fiat_amount: "20804",
      settlement_amount: "0.999961",
      ref_rate: null,
      ref_at: null,
    });
    expect(r?.gaian).toBeCloseTo(20804.8, 0);
    expect(r?.market).toBeNull();
    expect(r?.difference).toBeNull();
  });
  it("has nothing to show before the payout is quoted", () => {
    expect(rateReceipt({ ...line, settlement_amount: null })).toBeNull();
  });
});
