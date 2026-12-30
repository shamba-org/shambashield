import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface ChallengeTxInput {
  batchId: bigint;
  /** Batch cooperative wallet or the configured risk challenger. */
  challenger: string;
  reasonHash: string;
}

/** Build unsigned XDR for `challenge_observation`. The challenger signs it. */
export async function buildChallengeTx(
  _input: ChallengeTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildChallengeTx");
}
