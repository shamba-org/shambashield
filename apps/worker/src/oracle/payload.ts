import { createHash } from "node:crypto";
import {
  assertHex32,
  assertMmX100,
  ORACLE_OBSERVATION_DOMAIN,
  type Hex32,
} from "@shambashield/shared";
import { contractAddressToBytes } from "@shambashield/stellar";

export const OBSERVATION_DOMAIN = ORACLE_OBSERVATION_DOMAIN;
export const OBSERVATION_RECORD_FORMAT = "shambashield-observation/1";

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

export interface CanonicalObservationManifest {
  source: string;
  datasetVersion: string;
  rawUri: string;
  rawSha256: string;
  expectedDays: number;
  observedDays: number;
  totalMmX100: number;
}

export interface CanonicalObservationInput {
  contractId: string;
  /** On-chain batch ID. */
  batchId: bigint;
  /** Primary total: authoritative once policy agrees. */
  rainfallMmX100: number;
  /** Unix seconds when the observation record was created. */
  observedAt: bigint;
  primary: CanonicalObservationManifest;
  check: CanonicalObservationManifest;
}

function assertManifest(manifest: CanonicalObservationManifest, label: string): void {
  for (const field of ["source", "datasetVersion", "rawUri"] as const) {
    if (!manifest[field] || manifest[field].trim() === "") {
      throw new RangeError(`${label}.${field} must be non-empty.`);
    }
  }
  assertHex32(manifest.rawSha256, `${label}.rawSha256`);
  for (const field of ["expectedDays", "observedDays"] as const) {
    const value = manifest[field];
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`${label}.${field} must be a non-negative integer.`);
    }
  }
  assertMmX100(manifest.totalMmX100);
}

/**
 * Canonical observation record: fixed key order, integers as JSON
 * numbers, big values as decimal strings. The data hash commits to
 * both raw snapshots, so signers and auditors can reproduce it.
 */
export function canonicalObservationRecord(input: CanonicalObservationInput): string {
  if (!input.contractId || input.contractId.trim() === "") {
    throw new RangeError("contractId must be non-empty.");
  }
  if (typeof input.batchId !== "bigint" || input.batchId < 0n || input.batchId > U64_MAX) {
    throw new RangeError("batchId must be an unsigned 64-bit integer.");
  }
  assertMmX100(input.rainfallMmX100);
  if (
    typeof input.observedAt !== "bigint" ||
    input.observedAt < 0n ||
    input.observedAt > U64_MAX
  ) {
    throw new RangeError("observedAt must be an unsigned 64-bit integer.");
  }
  assertManifest(input.primary, "primary");
  assertManifest(input.check, "check");
  return JSON.stringify({
    format: OBSERVATION_RECORD_FORMAT,
    contractId: input.contractId,
    batchId: input.batchId.toString(),
    rainfallMmX100: input.rainfallMmX100,
    observedAt: input.observedAt.toString(),
    primary: {
      source: input.primary.source,
      datasetVersion: input.primary.datasetVersion,
      rawUri: input.primary.rawUri,
      rawSha256: input.primary.rawSha256,
      expectedDays: input.primary.expectedDays,
      observedDays: input.primary.observedDays,
      totalMmX100: input.primary.totalMmX100,
    },
    check: {
      source: input.check.source,
      datasetVersion: input.check.datasetVersion,
      rawUri: input.check.rawUri,
      rawSha256: input.check.rawSha256,
      expectedDays: input.check.expectedDays,
      observedDays: input.check.observedDays,
      totalMmX100: input.check.totalMmX100,
    },
  });
}

/** SHA-256 of the canonical observation record: the on-chain data hash. */
export function hashObservationRecord(canonical: string): Hex32 {
  return createHash("sha256").update(canonical, "utf8").digest("hex") as Hex32;
}
