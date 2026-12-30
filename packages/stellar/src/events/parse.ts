import { Address, xdr } from "@stellar/stellar-sdk";
import type { Hex32 } from "@shambashield/shared";
import type { OnChainBatchStatus } from "../bindings/cover-pool.ts";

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

function decodeBase64(label: string, base64: string): xdr.ScVal {
  try {
    return xdr.ScVal.fromXDR(base64, "base64");
  } catch {
    throw malformed(`${label} is not valid event XDR.`);
  }
}

function asSymbol(value: xdr.ScVal, label: string): string {
  if (!(value instanceof xdr.ScValSymbol) || typeof value.value !== "string") {
    throw malformed(`${label} must be a symbol.`);
  }
  return value.value;
}

function asU32(value: xdr.ScVal, label: string): number {
  if (!(value instanceof xdr.ScValU32) || typeof value.value !== "number") {
    throw malformed(`${label} must be a u32.`);
  }
  return value.value;
}

function asU64(value: xdr.ScVal, label: string): bigint {
  if (!(value instanceof xdr.ScValU64) || typeof value.value !== "bigint") {
    throw malformed(`${label} must be a u64.`);
  }
  return value.value;
}

function asI128(value: xdr.ScVal, label: string): bigint {
  if (!(value instanceof xdr.ScValI128)) {
    throw malformed(`${label} must be an i128.`);
  }
  const { hi, lo } = value.value;
  if (typeof hi !== "bigint" || typeof lo !== "bigint") {
    throw malformed(`${label} must be an i128.`);
  }
  return (hi << 64n) + lo;
}

function asBool(value: xdr.ScVal, label: string): boolean {
  if (!(value instanceof xdr.ScValBool) || typeof value.value !== "boolean") {
    throw malformed(`${label} must be a bool.`);
  }
  return value.value;
}

function bytesToHex(bytes: Uint8Array): Hex32 {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("") as Hex32;
}

function asBytes32(value: xdr.ScVal, label: string): Hex32 {
  if (!(value instanceof xdr.ScValBytes)) {
    throw malformed(`${label} must be 32 bytes.`);
  }
  const wrapped = value.value;
  if (wrapped === null || wrapped === undefined) {
    throw malformed(`${label} must be 32 bytes.`);
  }
  const bytes = wrapped.value;
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw malformed(`${label} must be 32 bytes.`);
  }
  return bytesToHex(bytes);
}

function asAddress(value: xdr.ScVal, label: string): string {
  if (!(value instanceof xdr.ScValAddress)) {
    throw malformed(`${label} must be an address.`);
  }
  try {
    return Address.fromScVal(value).toString();
  } catch {
    throw malformed(`${label} is not a valid address.`);
  }
}

function asStatus(value: xdr.ScVal, label: string): OnChainBatchStatus {
  if (!(value instanceof xdr.ScValVec)) {
    throw malformed(`${label} must be a batch status.`);
  }
  const items = value.value;
  if (!Array.isArray(items) || items.length !== 1) {
    throw malformed(`${label} must be a batch status.`);
  }
  const variant = items[0];
  if (!variant) {
    throw malformed(`${label} must be a batch status.`);
  }
  const name = asSymbol(variant, label);
  switch (name) {
    case "Active":
    case "Proposed":
    case "Disputed":
    case "Triggered":
    case "Expired":
      return name;
    default:
      throw malformed(`${label} has unknown status ${name}.`);
  }
}

function asMap(value: xdr.ScVal, label: string): Map<string, xdr.ScVal> {
  if (!(value instanceof xdr.ScValMap)) {
    throw malformed(`${label} payload must be a map.`);
  }
  const entries = value.value;
  if (!Array.isArray(entries)) {
    throw malformed(`${label} payload must be a map.`);
  }
  const out = new Map<string, xdr.ScVal>();
  for (const entry of entries) {
    out.set(asSymbol(entry.key, `${label} key`), entry.val);
  }
  return out;
}

function need(fields: Map<string, xdr.ScVal>, name: string): xdr.ScVal {
  const value = fields.get(name);
  if (!value) {
    throw malformed(`event is missing ${name}.`);
  }
  return value;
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
  if (raw.topics.length !== 2) {
    throw malformed("event must have exactly 2 topics (name, version).");
  }
  const [nameTopic, versionTopic] = raw.topics;
  if (!nameTopic || !versionTopic) {
    throw malformed("event must have exactly 2 topics (name, version).");
  }
  const name = asSymbol(decodeBase64("topic[0]", nameTopic), "event name");
  if (!KNOWN_EVENTS.has(name)) {
    throw new ContractEventError("UNKNOWN_EVENT", `unknown event ${name}.`);
  }
  const version = asU32(decodeBase64("topic[1]", versionTopic), "event version");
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
  const fields = asMap(decodeBase64("value", raw.value), name);
  switch (name) {
    case "batch_created":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        orgRef: asBytes32(need(fields, "org_ref"), "org_ref"),
        gridRef: asBytes32(need(fields, "grid_ref"), "grid_ref"),
        liability: asI128(need(fields, "liability"), "liability"),
        merkleRoot: asBytes32(need(fields, "merkle_root"), "merkle_root"),
        evaluationTs: asU64(need(fields, "evaluation_ts"), "evaluation_ts"),
        thresholdMmX100: asU32(need(fields, "threshold_mm_x100"), "threshold_mm_x100"),
      };
    case "capital_deposited":
      return {
        ...base,
        type: name,
        amount: asI128(need(fields, "amount"), "amount"),
        freeCapital: asI128(need(fields, "free_capital"), "free_capital"),
      };
    case "capital_withdrawn":
      return {
        ...base,
        type: name,
        amount: asI128(need(fields, "amount"), "amount"),
        to: asAddress(need(fields, "to"), "to"),
        freeCapital: asI128(need(fields, "free_capital"), "free_capital"),
      };
    case "cooperative_set":
      return {
        ...base,
        type: name,
        address: asAddress(need(fields, "address"), "address"),
        orgRef: asBytes32(need(fields, "org_ref"), "org_ref"),
        active: asBool(need(fields, "active"), "active"),
      };
    case "observation_proposed":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        rainfallMmX100: asU32(need(fields, "rainfall_mm_x100"), "rainfall_mm_x100"),
        dataHash: asBytes32(need(fields, "data_hash"), "data_hash"),
        challengeDeadline: asU64(need(fields, "challenge_deadline"), "challenge_deadline"),
      };
    case "observation_challenged":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        reasonHash: asBytes32(need(fields, "reason_hash"), "reason_hash"),
      };
    case "batch_finalized":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        status: asStatus(need(fields, "status"), "status"),
      };
    case "batch_resolved":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        status: asStatus(need(fields, "status"), "status"),
        evidenceHash: asBytes32(need(fields, "evidence_hash"), "evidence_hash"),
      };
    case "claim_paid":
      return {
        ...base,
        type: name,
        batchId: asU64(need(fields, "batch_id"), "batch_id"),
        wallet: asAddress(need(fields, "wallet"), "wallet"),
        amount: asI128(need(fields, "amount"), "amount"),
        leafHash: asBytes32(need(fields, "leaf_hash"), "leaf_hash"),
      };
    case "oracle_rotated":
      return {
        ...base,
        type: name,
        signerCount: asU32(need(fields, "signer_count"), "signer_count"),
        threshold: asU32(need(fields, "threshold"), "threshold"),
      };
    case "pause_changed":
      return {
        ...base,
        type: name,
        enrollmentPaused: asBool(need(fields, "enrollment_paused"), "enrollment_paused"),
      };
    default:
      throw new ContractEventError("UNKNOWN_EVENT", `unknown event ${name}.`);
  }
}
