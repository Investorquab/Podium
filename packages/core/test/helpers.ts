import { Account, Keypair } from "@stellar/stellar-sdk";

export const keys = (n: number) => Array.from({ length: n }, () => Keypair.random());
export const account = (kp: Keypair, seq = "100") => new Account(kp.publicKey(), seq);
