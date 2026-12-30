import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface ClaimTxInput {
  batchId: bigint;
  wallet: string;
  proof: readonly string[];
}

/** Build unsigned XDR for `claim`. The worker keeper signs it off-chain. */
export async function buildClaimTx(
  _input: ClaimTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildClaimTx");
}
