import type { StellarConfig } from "../config.ts";
import { argAddress, argBytes32, argU64 } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface ChallengeTxInput {
  batchId: bigint;
  /** Batch cooperative wallet or the configured risk challenger. */
  challenger: string;
  reasonHash: string;
  /** Fee payer and sequence source. Use the challenger: the contract requires its auth. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `challenge_observation`. The challenger signs it. */
export async function buildChallengeTx(
  input: ChallengeTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  return buildUnsignedTx(
    {
      functionName: "challenge_observation",
      args: [
        argU64(input.batchId, "batchId"),
        argAddress(input.challenger, "challenger"),
        argBytes32(input.reasonHash, "reasonHash"),
      ],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
