import { Networks } from "@stellar/stellar-sdk";
import type { StellarNetwork } from "./config.ts";

/** Passphrase used by a local standalone Stellar network. */
export const LOCAL_NETWORK_PASSPHRASE = "Standalone Network ; February 2017";

export function networkPassphraseFor(network: StellarNetwork): string {
  switch (network) {
    case "testnet":
      return Networks.TESTNET;
    case "mainnet":
      return Networks.PUBLIC;
    case "local":
      return LOCAL_NETWORK_PASSPHRASE;
  }
}

export function isMainnet(network: StellarNetwork): boolean {
  return network === "mainnet";
}
