import type { Hex32 } from "@shambashield/shared";
import type { OnChainBatchStatus } from "../bindings/cover-pool.ts";
import {
  decodeBase64,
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
import type { xdr } from "@stellar/stellar-sdk";

/**
 * Event schema version the parser accepts. The contract emits
 * `EVENT_VERSION = 1` as the second topic of every event. Any other
 * version fails closed so operations notices a schema change.
 */
export const COVER_POOL_EVENT_VERSION = 1;

export type ContractEventErrorCode =
  | "UNKNOWN_EVENT"
  | "UNKNOWN_EVENT_VERSION"
  | "MALFORMED_EVENT";

export class ContractEventError extends Error {
  readonly code: ContractEventErrorCode;

  constructor(code: ContractEventErrorCode, message: string) {
    super(message);
    this.name = "ContractEventError";
    this.code = code;
  }
}

/**
 * Raw Soroban RPC event fields the parser needs. Map `getEvents`
 * output to this shape before parsing.
 */
export interface RawContractEvent {
  /** Base64 XDR ScVals: [event-name symbol, version u32]. */
  readonly topics: readonly string[];
  /** Base64 XDR ScVal map keyed by field-name symbols. */
  readonly value: string;
  readonly ledger: number;
  readonly txHash: string;
}

interface ParsedEventBase {
  readonly ledger: number;
  readonly txHash: string;
  readonly version: typeof COVER_POOL_EVENT_VERSION;
}

export interface BatchCreatedEvent extends ParsedEventBase {
  readonly type: "batch_created";
  readonly batchId: bigint;
  readonly orgRef: Hex32;
  readonly gridRef: Hex32;
  readonly liability: bigint;
  readonly merkleRoot: Hex32;
  readonly evaluationTs: bigint;
  readonly thresholdMmX100: number;
}

export interface CapitalDepositedEvent extends ParsedEventBase {
  readonly type: "capital_deposited";
  readonly amount: bigint;
  readonly freeCapital: bigint;
}

export interface CapitalWithdrawnEvent extends ParsedEventBase {
  readonly type: "capital_withdrawn";
  readonly amount: bigint;
  readonly to: string;
  readonly freeCapital: bigint;
}

export interface CooperativeSetEvent extends ParsedEventBase {
  readonly type: "cooperative_set";
  readonly address: string;
  readonly orgRef: Hex32;
  readonly active: boolean;
}

export interface ObservationProposedEvent extends ParsedEventBase {
  readonly type: "observation_proposed";
  readonly batchId: bigint;
  readonly rainfallMmX100: number;
  readonly dataHash: Hex32;
  readonly challengeDeadline: bigint;
}

export interface ObservationChallengedEvent extends ParsedEventBase {
  readonly type: "observation_challenged";
  readonly batchId: bigint;
  readonly reasonHash: Hex32;
}

export interface BatchFinalizedEvent extends ParsedEventBase {
  readonly type: "batch_finalized";
  readonly batchId: bigint;
  readonly status: OnChainBatchStatus;
}

export interface BatchResolvedEvent extends ParsedEventBase {
  readonly type: "batch_resolved";
  readonly batchId: bigint;
  readonly status: OnChainBatchStatus;
  readonly evidenceHash: Hex32;
}

export interface ClaimPaidEvent extends ParsedEventBase {
  readonly type: "claim_paid";
  readonly batchId: bigint;
  readonly wallet: string;
  readonly amount: bigint;
  readonly leafHash: Hex32;
}

export interface OracleRotatedEvent extends ParsedEventBase {
  readonly type: "oracle_rotated";
  readonly signerCount: number;
  readonly threshold: number;
}

export interface PauseChangedEvent extends ParsedEventBase {
  readonly type: "pause_changed";
  readonly enrollmentPaused: boolean;
}

export type ParsedContractEvent =
  | BatchCreatedEvent
  | CapitalDepositedEvent
  | CapitalWithdrawnEvent
  | CooperativeSetEvent
  | ObservationProposedEvent
  | ObservationChallengedEvent
  | BatchFinalizedEvent
  | BatchResolvedEvent
  | ClaimPaidEvent
  | OracleRotatedEvent
  | PauseChangedEvent;

function malformed(message: string): ContractEventError {
  return new ContractEventError("MALFORMED_EVENT", message);
}

function asStatus(value: xdr.ScVal, label: string): OnChainBatchStatus {
  const items = readVec(value, label);
  if (items.length !== 1) {
    throw new ScValDecodeError(`${label} must be a batch status.`);
  }
  const variant = items[0];
  if (!variant) {
    throw new ScValDecodeError(`${label} must be a batch status.`);
  }
  const name = readSymbol(variant, label);
  switch (name) {
    case "Active":
    case "Proposed":
    case "Disputed":
    case "Triggered":
    case "Expired":
      return name;
    default:
      throw new ScValDecodeError(`${label} has unknown status ${name}.`);
  }
}

const KNOWN_EVENTS = new Set([
  "batch_created",
  "capital_deposited",
  "capital_withdrawn",
  "cooperative_set",
  "observation_proposed",
  "observation_challenged",
  "batch_finalized",
  "batch_resolved",
  "claim_paid",
  "oracle_rotated",
  "pause_changed",
]);

/**
 * Parse one raw CoverPool contract event into a typed payload.
 * Unknown event names, unsupported versions, and malformed payloads
 * throw `ContractEventError` so chain sync fails closed and alerts.
 */
export function parseContractEvent(raw: RawContractEvent): ParsedContractEvent {
  try {
    return parseInner(raw);
  } catch (error) {
    if (error instanceof ScValDecodeError) {
      throw malformed(error.message);
    }
    throw error;
  }
}

function parseInner(raw: RawContractEvent): ParsedContractEvent {
  if (raw.topics.length !== 2) {
    throw malformed("event must have exactly 2 topics (name, version).");
  }
  const [nameTopic, versionTopic] = raw.topics;
  if (!nameTopic || !versionTopic) {
    throw malformed("event must have exactly 2 topics (name, version).");
  }
  const name = readSymbol(decodeBase64("topic[0]", nameTopic), "event name");
  if (!KNOWN_EVENTS.has(name)) {
    throw new ContractEventError("UNKNOWN_EVENT", `unknown event ${name}.`);
  }
  const version = readU32(decodeBase64("topic[1]", versionTopic), "event version");
  if (version !== COVER_POOL_EVENT_VERSION) {
    throw new ContractEventError(
      "UNKNOWN_EVENT_VERSION",
      `unsupported event version ${version} for ${name}; failing closed.`,
    );
  }
  const base = {
    ledger: raw.ledger,
    txHash: raw.txHash,
    version: COVER_POOL_EVENT_VERSION as typeof COVER_POOL_EVENT_VERSION,
  };
  const fields = readMap(decodeBase64("value", raw.value), name);
  switch (name) {
    case "batch_created":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        orgRef: readBytes32(needField(fields, "org_ref"), "org_ref"),
        gridRef: readBytes32(needField(fields, "grid_ref"), "grid_ref"),
        liability: readI128(needField(fields, "liability"), "liability"),
        merkleRoot: readBytes32(needField(fields, "merkle_root"), "merkle_root"),
        evaluationTs: readU64(needField(fields, "evaluation_ts"), "evaluation_ts"),
        thresholdMmX100: readU32(needField(fields, "threshold_mm_x100"), "threshold_mm_x100"),
      };
    case "capital_deposited":
      return {
        ...base,
        type: name,
        amount: readI128(needField(fields, "amount"), "amount"),
        freeCapital: readI128(needField(fields, "free_capital"), "free_capital"),
      };
    case "capital_withdrawn":
      return {
        ...base,
        type: name,
        amount: readI128(needField(fields, "amount"), "amount"),
        to: readAddress(needField(fields, "to"), "to"),
        freeCapital: readI128(needField(fields, "free_capital"), "free_capital"),
      };
    case "cooperative_set":
      return {
        ...base,
        type: name,
        address: readAddress(needField(fields, "address"), "address"),
        orgRef: readBytes32(needField(fields, "org_ref"), "org_ref"),
        active: readBool(needField(fields, "active"), "active"),
      };
    case "observation_proposed":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        rainfallMmX100: readU32(needField(fields, "rainfall_mm_x100"), "rainfall_mm_x100"),
        dataHash: readBytes32(needField(fields, "data_hash"), "data_hash"),
        challengeDeadline: readU64(
          needField(fields, "challenge_deadline"),
          "challenge_deadline",
        ),
      };
    case "observation_challenged":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        reasonHash: readBytes32(needField(fields, "reason_hash"), "reason_hash"),
      };
    case "batch_finalized":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        status: asStatus(needField(fields, "status"), "status"),
      };
    case "batch_resolved":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        status: asStatus(needField(fields, "status"), "status"),
        evidenceHash: readBytes32(needField(fields, "evidence_hash"), "evidence_hash"),
      };
    case "claim_paid":
      return {
        ...base,
        type: name,
        batchId: readU64(needField(fields, "batch_id"), "batch_id"),
        wallet: readAddress(needField(fields, "wallet"), "wallet"),
        amount: readI128(needField(fields, "amount"), "amount"),
        leafHash: readBytes32(needField(fields, "leaf_hash"), "leaf_hash"),
      };
    case "oracle_rotated":
      return {
        ...base,
        type: name,
        signerCount: readU32(needField(fields, "signer_count"), "signer_count"),
        threshold: readU32(needField(fields, "threshold"), "threshold"),
      };
    case "pause_changed":
      return {
        ...base,
        type: name,
        enrollmentPaused: readBool(needField(fields, "enrollment_paused"), "enrollment_paused"),
      };
    default:
      throw new ContractEventError("UNKNOWN_EVENT", `unknown event ${name}.`);
  }
}
