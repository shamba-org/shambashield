import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface OracleSignatureInput {
  /** Configured oracle signer Ed25519 public key. */
  signer: string;
  /** Ed25519 signature over the observation payload hash. */
  signature: string;
}

export interface ProposeObservationTxInput {
  batchId: bigint;
  rainfallMmX100: number;
  dataHash: string;
  observedAt: bigint;
  signatures: readonly OracleSignatureInput[];
}

/** Build unsigned XDR for `propose_observation`. */
export async function buildProposeObservationTx(
  _input: ProposeObservationTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildProposeObservationTx");
}
