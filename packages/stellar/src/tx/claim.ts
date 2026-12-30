import { MAX_PROOF_DEPTH } from "@shambashield/shared";
import type { StellarConfig } from "../config.ts";
import { argAddress, argBytes32, argU64, argVec } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface ClaimTxInput {
  batchId: bigint;
  wallet: string;
  /** Merkle proof hashes as hex. Empty for a single-leaf batch, at most 32. */
  proof: readonly string[];
  /** Fee payer and sequence source. The keeper submits claims. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `claim`. The worker keeper signs it off-chain. */
export async function buildClaimTx(
  input: ClaimTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  if (input.proof.length > MAX_PROOF_DEPTH) {
    throw new RangeError(`proof must have at most ${MAX_PROOF_DEPTH} entries.`);
  }
  return buildUnsignedTx(
    {
      functionName: "claim",
      args: [
        argU64(input.batchId, "batchId"),
        argAddress(input.wallet, "wallet"),
        argVec(input.proof.map((entry, index) => argBytes32(entry, `proof[${index}]`))),
      ],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
