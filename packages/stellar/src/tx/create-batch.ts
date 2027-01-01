import type { StellarConfig } from "../config.ts";
import { argAddress, argBytes32, argI128, argU32, argU64 } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface CreateBatchTxInput {
  orgRef: string;
  gridRef: string;
  challenger: string;
  /** Off-chain batch UUID (dashes stripped) stored for leaf verification. */
  batchUuid: string;
  seasonStartTs: bigint;
  seasonEndTs: bigint;
  evaluationTs: bigint;
  thresholdMmX100: number;
  payoutAmountStroops: bigint;
  enrollmentCount: number;
  merkleRoot: string;
  premiumStroops: bigint;
  /** Fee payer and sequence source. Use the cooperative wallet: the contract requires its auth. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `create_batch`. The cooperative wallet signs it. */
export async function buildCreateBatchTx(
  input: CreateBatchTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  return buildUnsignedTx(
    {
      functionName: "create_batch",
      args: [
        argBytes32(input.orgRef, "orgRef"),
        argBytes32(input.gridRef, "gridRef"),
        argAddress(input.challenger, "challenger"),
        argBytes32(input.batchUuid, "batchUuid"),
        argU64(input.seasonStartTs, "seasonStartTs"),
        argU64(input.seasonEndTs, "seasonEndTs"),
        argU64(input.evaluationTs, "evaluationTs"),
        argU32(input.thresholdMmX100, "thresholdMmX100"),
        argI128(input.payoutAmountStroops, "payoutAmountStroops"),
        argU32(input.enrollmentCount, "enrollmentCount"),
        argBytes32(input.merkleRoot, "merkleRoot"),
        argI128(input.premiumStroops, "premiumStroops"),
      ],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
