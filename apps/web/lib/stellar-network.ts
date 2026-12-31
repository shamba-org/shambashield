/** Public Stellar network metadata for wallet signing. */
export const STELLAR_NETWORKS = {
  testnet: {
    passphrase: "Test SDF Network ; September 2015",
    freighterNetwork: "TESTNET",
  },
  mainnet: {
    passphrase: "Public Global Stellar Network ; September 2015",
    freighterNetwork: "PUBLIC",
  },
} as const;

export type StellarNetworkName = keyof typeof STELLAR_NETWORKS;

export function networkDetails(network: string): (typeof STELLAR_NETWORKS)[StellarNetworkName] {
  if (network === "mainnet") {
    return STELLAR_NETWORKS.mainnet;
  }
  return STELLAR_NETWORKS.testnet;
}
