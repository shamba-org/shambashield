import { NotImplementedError } from "@shambashield/shared";
import type { Hex32 } from "@shambashield/shared";

export interface ObservationInput {
  contractId: string;
  batchId: bigint;
  rainfallMmX100: number;
  dataHash: Hex32;
  observedAt: bigint;
}

/**
 * Hash the observation payload:
 * SHA-256("SHAMBA_OBS_V1" || contract_id || batch_id || rainfall || data_hash || observed_at)
 */
export async function computeObservationHash(
  _input: ObservationInput,
): Promise<Hex32> {
  throw new NotImplementedError("computeObservationHash");
}
