import type { StellarConfig } from "../config.ts";
import { argU64 } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface FinalizeTxInput {
  batchId: bigint;
  /** Fee payer and sequence source. Any funded account may finalize. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `finalize_batch`. Any account may submit it. */
export async function buildFinalizeTx(
  input: FinalizeTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  return buildUnsignedTx(
    {
      functionName: "finalize_batch",
      args: [argU64(input.batchId, "batchId")],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
