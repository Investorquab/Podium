import { describe, expect, it } from "vitest";
import { fromStroops, isAmount, splitAmount, sumAmounts, toStroops } from "../src/money.js";

describe("money", () => {
  it("round-trips amounts with 7 decimals", () => {
    expect(toStroops("1.5")).toBe(15_000_000n);
    expect(fromStroops(15_000_000n)).toBe("1.5");
    expect(fromStroops(1n)).toBe("0.0000001");
    expect(fromStroops(20_000_000n)).toBe("2");
  });

  it("rejects malformed amounts", () => {
    for (const bad of ["", "-1", "1.", ".5", "01", "1.12345678", "1e5", "abc", " 1"]) {
      expect(isAmount(bad)).toBe(false);
      expect(() => toStroops(bad)).toThrow();
    }
  });

  it("adds without floating point errors", () => {
    expect(sumAmounts(["0.1", "0.2"])).toBe("0.3");
  });

  it("splits a team prize so parts add up exactly", () => {
    const parts = splitAmount("100", [1, 1, 1]);
    expect(parts).toEqual(["33.3333334", "33.3333333", "33.3333333"]);
    expect(sumAmounts(parts)).toBe("100");
    expect(splitAmount("600", [50, 30, 20])).toEqual(["300", "180", "120"]);
    expect(() => splitAmount("1", [0])).toThrow();
    expect(() => splitAmount("1", [1.5])).toThrow();
  });
});
