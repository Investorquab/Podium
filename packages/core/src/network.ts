import { Asset, Networks } from "@stellar/stellar-sdk";

export interface PodiumNetwork {
  name: "testnet" | "public";
  passphrase: string;
  horizonUrl: string;
  /** The USDC asset Gaian settles in on this network. */
  usdc: Asset;
  explorer: string;
}

/** Circle's testnet USDC, the asset Gaian's sandbox expects on Stellar (chainId 148). */
export const TESTNET_USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export const TESTNET: PodiumNetwork = {
  name: "testnet",
  passphrase: Networks.TESTNET,
  horizonUrl: "https://horizon-testnet.stellar.org",
  usdc: new Asset("USDC", TESTNET_USDC_ISSUER),
  explorer: "https://stellar.expert/explorer/testnet",
};

export const explorerTx = (net: PodiumNetwork, hash: string) => `${net.explorer}/tx/${hash}`;
export const explorerAccount = (net: PodiumNetwork, id: string) => `${net.explorer}/account/${id}`;

import type { TransactionBuilder } from "@stellar/stellar-sdk";
/** Anything TransactionBuilder accepts as a source: an Account or a Horizon AccountResponse. */
export type SourceAccount = ConstructorParameters<typeof TransactionBuilder>[0];
