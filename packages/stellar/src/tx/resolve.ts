import type { StellarConfig } from "../config.ts";
import { argBool, argBytes32, argU64 } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface ResolveTxInput {
  batchId: bigint;
  triggered: boolean;
  evidenceHash: string;
  /** Fee payer and sequence source. Use the admin: the contract requires its auth. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `resolve_batch`. The admin multisig signs it. */
export async function buildResolveTx(
  input: ResolveTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  return buildUnsignedTx(
    {
      functionName: "resolve_batch",
      args: [
        argU64(input.batchId, "batchId"),
        argBool(input.triggered),
        argBytes32(input.evidenceHash, "evidenceHash"),
      ],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
