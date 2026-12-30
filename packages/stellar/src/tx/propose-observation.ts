import type { StellarConfig } from "../config.ts";
import { argBytes32, argBytes64, argMap, argU32, argU64, argVec } from "./args.ts";
import { buildUnsignedTx, type TxServer } from "./build.ts";

export interface OracleSignatureInput {
  /** Configured oracle signer Ed25519 public key as 64 hex characters. */
  signer: string;
  /** Ed25519 signature over the observation payload as 128 hex characters. */
  signature: string;
}

export interface ProposeObservationTxInput {
  batchId: bigint;
  rainfallMmX100: number;
  dataHash: string;
  observedAt: bigint;
  signatures: readonly OracleSignatureInput[];
  /** Fee payer and sequence source. Any funded account may submit. */
  sourcePublicKey: string;
}

/** Build unsigned XDR for `propose_observation`. */
export async function buildProposeObservationTx(
  input: ProposeObservationTxInput,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  if (input.signatures.length === 0) {
    throw new RangeError("signatures must include at least one oracle signature.");
  }
  return buildUnsignedTx(
    {
      functionName: "propose_observation",
      args: [
        argU64(input.batchId, "batchId"),
        argU32(input.rainfallMmX100, "rainfallMmX100"),
        argBytes32(input.dataHash, "dataHash"),
        argU64(input.observedAt, "observedAt"),
        argVec(
          input.signatures.map((entry, index) =>
            argMap({
              signer: argBytes32(entry.signer, `signatures[${index}].signer`),
              signature: argBytes64(entry.signature, `signatures[${index}].signature`),
            }),
          ),
        ),
      ],
      sourcePublicKey: input.sourcePublicKey,
    },
    config,
    server,
  );
}
