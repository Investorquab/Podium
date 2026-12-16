import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network.js";
import { parseSep7, sep7TxUri } from "../src/sep7.js";

describe("SEP-7", () => {
  it("builds a tx URI with callback, passphrase and message", () => {
    const uri = sep7TxUri({
      xdr: "AAAA+/==",
      passphrase: TESTNET.passphrase,
      callback: "https://podium.example/api/sign/r1",
      msg: "Approve run 2: 1,250 USDC to 6 people",
    });
    expect(uri.startsWith("web+stellar:tx?xdr=")).toBe(true);
    expect(uri).not.toContain("+/");
    const p = parseSep7(uri);
    expect(p.xdr).toBe("AAAA+/==");
    expect(p.callback).toBe("url:https://podium.example/api/sign/r1");
    expect(p.network_passphrase).toBe(TESTNET.passphrase);
    expect(p.msg).toBe("Approve run 2: 1,250 USDC to 6 people");
  });

  it("limits the message to 300 characters", () => {
    expect(() => sep7TxUri({ xdr: "A", passphrase: "p", msg: "x".repeat(301) })).toThrow();
  });
});
