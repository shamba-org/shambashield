import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { assertHex32, type Hex32 } from "@shambashield/shared";
import {
  needField,
  readAddress,
  readBool,
  readBytes32,
  readI128,
  readMap,
  readSymbol,
  readU32,
  readU64,
  readVec,
  ScValDecodeError,
} from "../scval.ts";

/**
 * TypeScript mirror of CoverPool contract data.
 * Regenerate or update this file when the contract types change.
 */
export type OnChainBatchStatus =
  | "Active"
  | "Proposed"
  | "Disputed"
  | "Triggered"
  | "Expired";

export interface OnChainConfig {
  admin: string;
  capitalProvider: string;
  pauseGuardian: string;
  riskChallenger: string;
  usdc: string;
  oracleSigners: readonly string[];
  oracleThreshold: number;
  challengeWindowSecs: bigint;
  manualGraceSecs: bigint;
  enrollmentPaused: boolean;
  openProposals: number;
}

export interface OnChainBatch {
  orgRef: string;
  gridRef: string;
  challenger: string;
  seasonStartTs: bigint;
  seasonEndTs: bigint;
  evaluationTs: bigint;
  thresholdMmX100: number;
  payoutAmount: bigint;
  enrollmentCount: number;
  merkleRoot: string;
  liability: bigint;
  status: OnChainBatchStatus;
  proposedRainfallMmX100: number | null;
  proposedDataHash: string | null;
  proposedAt: bigint | null;
  challengeDeadline: bigint | null;
  resolvedAt: bigint | null;
  paidAmount: bigint;
}

/** USDC Stellar Asset Contract balance entry for one holder. */
export interface SacBalance {
  amount: bigint;
  authorized: boolean;
  clawback: boolean;
}

const U64_MAX = (1n << 64n) - 1n;

/**
 * Storage key builders. The contract's `DataKey` enum serializes each
 * variant as a vec of the variant name plus its payload. Instance keys
 * (Config, ReservedLiability, NextBatchId) are looked up inside the
 * contract instance entry; the rest are persistent ledger keys.
 */
function enumKey(variant: string, ...args: xdr.ScVal[]): xdr.ScVal {
  return new xdr.ScValVec([nativeToScVal(variant, { type: "symbol" }), ...args]);
}

export function configKey(): xdr.ScVal {
  return enumKey("Config");
}

export function reservedLiabilityKey(): xdr.ScVal {
  return enumKey("ReservedLiability");
}

export function nextBatchIdKey(): xdr.ScVal {
  return enumKey("NextBatchId");
}

function addressToScVal(address: string, label: string): xdr.ScVal {
  try {
    return Address.fromString(address).toScVal();
  } catch {
    throw new RangeError(`${label} must be a valid Stellar address.`);
  }
}

export function cooperativeKey(address: string): xdr.ScVal {
  return enumKey("Cooperative", addressToScVal(address, "cooperative address"));
}

export function batchKey(batchId: bigint): xdr.ScVal {
  if (batchId < 0n || batchId > U64_MAX) {
    throw new RangeError("batchId must fit in an unsigned 64-bit integer.");
  }
  return enumKey("Batch", nativeToScVal(batchId, { type: "u64" }));
}

export function claimedKey(leafHash: string): xdr.ScVal {
  const checked = assertHex32(leafHash, "leafHash");
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(checked.slice(i * 2, i * 2 + 2), 16);
  }
  return enumKey("Claimed", nativeToScVal(bytes, { type: "bytes" }));
}

/** SAC `Balance` key for a holder on the USDC contract. */
export function sacBalanceKey(holder: string): xdr.ScVal {
  return enumKey("Balance", addressToScVal(holder, "balance holder"));
}

/** Find an instance-storage value by key. Returns null when absent. */
export function findInstanceEntry(
  instance: xdr.ScContractInstance,
  key: xdr.ScVal,
): xdr.ScVal | null {
  const storage = instance.storage;
  if (!Array.isArray(storage)) {
    return null;
  }
  const wanted = key.toXDR("base64");
  for (const entry of storage) {
    if (entry.key.toXDR("base64") === wanted) {
      return entry.val;
    }
  }
  return null;
}

/** Unwrap the value of a contract-data ledger entry. */
export function entryDataValue(entry: xdr.LedgerEntryData, label: string): xdr.ScVal {
  if (!(entry instanceof xdr.LedgerEntryDataContractData)) {
    throw new ScValDecodeError(`${label} is not a contract-data entry.`);
  }
  return entry.value.val;
}

export function decodeBatchStatus(value: xdr.ScVal): OnChainBatchStatus {
  const items = readVec(value, "status");
  if (items.length !== 1) {
    throw new ScValDecodeError("status must be a batch status.");
  }
  const variant = items[0];
  if (!variant) {
    throw new ScValDecodeError("status must be a batch status.");
  }
  const name = readSymbol(variant, "status");
  switch (name) {
    case "Active":
    case "Proposed":
    case "Disputed":
    case "Triggered":
    case "Expired":
      return name;
    default:
      throw new ScValDecodeError(`status has unknown variant ${name}.`);
  }
}

function readOption<T>(
  value: xdr.ScVal,
  label: string,
  read: (inner: xdr.ScVal, innerLabel: string) => T,
): T | null {
  const items = readVec(value, label);
  if (items.length === 0) {
    return null;
  }
  if (items.length !== 1) {
    throw new ScValDecodeError(`${label} must be an option.`);
  }
  const inner = items[0];
  if (!inner) {
    throw new ScValDecodeError(`${label} must be an option.`);
  }
  return read(inner, label);
}

export function decodeConfig(value: xdr.ScVal): OnChainConfig {
  const fields = readMap(value, "Config");
  const signers = readVec(needField(fields, "oracle_signers"), "oracle_signers");
  if (signers.length !== 3) {
    throw new ScValDecodeError("Config.oracle_signers must have 3 keys.");
  }
  return {
    admin: readAddress(needField(fields, "admin"), "admin"),
    capitalProvider: readAddress(needField(fields, "capital_provider"), "capital_provider"),
    pauseGuardian: readAddress(needField(fields, "pause_guardian"), "pause_guardian"),
    riskChallenger: readAddress(needField(fields, "risk_challenger"), "risk_challenger"),
    usdc: readAddress(needField(fields, "usdc"), "usdc"),
    oracleSigners: signers.map((signer, index) =>
      readBytes32(signer, `oracle_signers[${index}]`),
    ),
    oracleThreshold: readU32(needField(fields, "oracle_threshold"), "oracle_threshold"),
    challengeWindowSecs: readU64(
      needField(fields, "challenge_window_secs"),
      "challenge_window_secs",
    ),
    manualGraceSecs: readU64(needField(fields, "manual_grace_secs"), "manual_grace_secs"),
    enrollmentPaused: readBool(needField(fields, "enrollment_paused"), "enrollment_paused"),
    openProposals: readU32(needField(fields, "open_proposals"), "open_proposals"),
  };
}

export function decodeReservedLiability(value: xdr.ScVal): bigint {
  return readI128(value, "ReservedLiability");
}

export function decodeNextBatchId(value: xdr.ScVal): bigint {
  return readU64(value, "NextBatchId");
}

export function decodeBatch(value: xdr.ScVal): OnChainBatch {
  const fields = readMap(value, "Batch");
  return {
    orgRef: readBytes32(needField(fields, "org_ref"), "org_ref"),
    gridRef: readBytes32(needField(fields, "grid_ref"), "grid_ref"),
    challenger: readAddress(needField(fields, "challenger"), "challenger"),
    seasonStartTs: readU64(needField(fields, "season_start_ts"), "season_start_ts"),
    seasonEndTs: readU64(needField(fields, "season_end_ts"), "season_end_ts"),
    evaluationTs: readU64(needField(fields, "evaluation_ts"), "evaluation_ts"),
    thresholdMmX100: readU32(needField(fields, "threshold_mm_x100"), "threshold_mm_x100"),
    payoutAmount: readI128(needField(fields, "payout_amount"), "payout_amount"),
    enrollmentCount: readU32(needField(fields, "enrollment_count"), "enrollment_count"),
    merkleRoot: readBytes32(needField(fields, "merkle_root"), "merkle_root"),
    liability: readI128(needField(fields, "liability"), "liability"),
    status: decodeBatchStatus(needField(fields, "status")),
    proposedRainfallMmX100: readOption(
      needField(fields, "proposed_rainfall_mm_x100"),
      "proposed_rainfall_mm_x100",
      readU32,
    ),
    proposedDataHash: readOption(
      needField(fields, "proposed_data_hash"),
      "proposed_data_hash",
      (inner, label): Hex32 => readBytes32(inner, label),
    ),
    proposedAt: readOption(needField(fields, "proposed_at"), "proposed_at", readU64),
    challengeDeadline: readOption(
      needField(fields, "challenge_deadline"),
      "challenge_deadline",
      readU64,
    ),
    resolvedAt: readOption(needField(fields, "resolved_at"), "resolved_at", readU64),
    paidAmount: readI128(needField(fields, "paid_amount"), "paid_amount"),
  };
}

export function decodeSacBalance(value: xdr.ScVal): SacBalance {
  const fields = readMap(value, "SAC balance");
  return {
    amount: readI128(needField(fields, "amount"), "amount"),
    authorized: readBool(needField(fields, "authorized"), "authorized"),
    clawback: readBool(needField(fields, "clawback"), "clawback"),
  };
}
