import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface ProposeObservationTxInput {
  batchId: bigint;
  rainfallMmX100: number;
  dataHash: string;
  observedAt: bigint;
  signatures: readonly string[];
}

/** Build unsigned XDR for `propose_observation`. */
export async function buildProposeObservationTx(
  _input: ProposeObservationTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildProposeObservationTx");
}
