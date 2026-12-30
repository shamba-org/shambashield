import { createHash } from "node:crypto";
import { assertHex32, type Hex32 } from "@shambashield/shared";
import { contractAddressToBytes } from "@shambashield/stellar";

export const OBSERVATION_DOMAIN = "SHAMBA_OBS_V1";

export interface ObservationInput {
  contractId: string;
  batchId: bigint;
  rainfallMmX100: number;
  dataHash: Hex32;
  observedAt: bigint;
}

const U32_MAX = 0xffff_ffff;
const U64_MAX = (1n << 64n) - 1n;

function u64be(value: bigint, label: string): Buffer {
  if (typeof value !== "bigint" || value < 0n || value > U64_MAX) {
    throw new RangeError(`${label} must be an unsigned 64-bit integer.`);
  }
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(value);
  return out;
}

/**
 * Hash the observation payload:
 * SHA-256("SHAMBA_OBS_V1" || contract_id || batch_id || rainfall || data_hash || observed_at)
 *
 * The byte layout matches the contract's observation_payload exactly:
 * domain string, raw 32 contract hash bytes, big-endian u64 batch ID,
 * big-endian u32 rainfall, 32 data hash bytes, big-endian u64 time.
 * A fixed vector in the contract tests pins both implementations.
 */
export async function computeObservationHash(input: ObservationInput): Promise<Hex32> {
  let contractBytes: Uint8Array;
  try {
    contractBytes = contractAddressToBytes(input.contractId);
  } catch {
    throw new RangeError("contractId must be a valid contract address.");
  }
  if (
    !Number.isInteger(input.rainfallMmX100) ||
    input.rainfallMmX100 < 0 ||
    input.rainfallMmX100 > U32_MAX
  ) {
    throw new RangeError("rainfallMmX100 must be an unsigned 32-bit integer.");
  }
  const rainfall = Buffer.alloc(4);
  rainfall.writeUInt32BE(input.rainfallMmX100);
  const preimage = Buffer.concat([
    Buffer.from(OBSERVATION_DOMAIN, "utf8"),
    Buffer.from(contractBytes),
    u64be(input.batchId, "batchId"),
    rainfall,
    Buffer.from(assertHex32(input.dataHash, "dataHash"), "hex"),
    u64be(input.observedAt, "observedAt"),
  ]);
  return createHash("sha256").update(preimage).digest("hex") as Hex32;
}
