/** Network targets supported by the client. Mainnet is for the audited pilot only. */
export type StellarNetwork = "local" | "testnet" | "mainnet";

/** Pinned Stellar Hacks: Full Orbit versions. Keep in sync with the docs. */
export const PINNED_STELLAR_VERSIONS = {
  protocol: "30 \"Bell\"",
  stellarCli: "30.0.1",
  sorobanSdk: "30.0.0",
  stellarSdk: "17.4.0",
} as const;

export interface StellarConfig {
  network: StellarNetwork;
  rpcUrl: string;
  networkPassphrase: string;
  /** Set after contract deployment. Null in the scaffold. */
  coverPoolContractId: string | null;
  /** USDC Stellar Asset Contract address for the selected network. */
  usdcSacAddress: string | null;
}

export function isContractId(value: string): boolean {
  return /^C[A-Z2-7]{55}$/.test(value);
}
