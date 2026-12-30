import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface ResolveTxInput {
  batchId: bigint;
  triggered: boolean;
  evidenceHash: string;
}

/** Build unsigned XDR for `resolve_batch`. The admin multisig signs it. */
export async function buildResolveTx(
  _input: ResolveTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildResolveTx");
}
