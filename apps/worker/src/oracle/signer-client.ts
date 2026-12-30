import { NotImplementedError } from "@shambashield/shared";
import type { Hex32 } from "@shambashield/shared";

/** Ask independent signers for signatures. Private keys never enter this service. */
export async function requestOracleSignatures(
  _payloadHash: Hex32,
): Promise<string[]> {
  throw new NotImplementedError("requestOracleSignatures");
}
