import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

/** Build unsigned XDR for `finalize_batch`. Any account may submit it. */
export async function buildFinalizeTx(
  _batchId: bigint,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildFinalizeTx");
}
