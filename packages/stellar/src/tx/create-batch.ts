import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";

export interface CreateBatchTxInput {
  orgRef: string;
  gridRef: string;
  challenger: string;
  seasonStartTs: bigint;
  seasonEndTs: bigint;
  evaluationTs: bigint;
  thresholdMmX100: number;
  payoutAmountStroops: bigint;
  enrollmentCount: number;
  merkleRoot: string;
  premiumStroops: bigint;
}

/** Build unsigned XDR for `create_batch`. The cooperative wallet signs it. */
export async function buildCreateBatchTx(
  _input: CreateBatchTxInput,
  _config: StellarConfig,
): Promise<string> {
  throw new NotImplementedError("buildCreateBatchTx");
}
