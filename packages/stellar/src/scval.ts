import { Address, xdr } from "@stellar/stellar-sdk";
import type { Hex32 } from "@shambashield/shared";

/**
 * Shared strict ScVal readers for contract data (events and ledger state).
 * Every reader throws `ScValDecodeError` on a type or shape mismatch.
 * Callers map that to their own boundary error. No Node-only APIs here:
 * this module must stay dependency-free beyond the Stellar SDK.
 */
export class ScValDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScValDecodeError";
  }
}

export function decodeBase64(label: string, base64: string): xdr.ScVal {
  try {
    return xdr.ScVal.fromXDR(base64, "base64");
  } catch {
    throw new ScValDecodeError(`${label} is not valid XDR.`);
  }
}

export function readSymbol(value: xdr.ScVal, label: string): string {
  if (!(value instanceof xdr.ScValSymbol) || typeof value.value !== "string") {
    throw new ScValDecodeError(`${label} must be a symbol.`);
  }
  return value.value;
}

export function readU32(value: xdr.ScVal, label: string): number {
  if (!(value instanceof xdr.ScValU32) || typeof value.value !== "number") {
    throw new ScValDecodeError(`${label} must be a u32.`);
  }
  return value.value;
}

export function readU64(value: xdr.ScVal, label: string): bigint {
  if (!(value instanceof xdr.ScValU64) || typeof value.value !== "bigint") {
    throw new ScValDecodeError(`${label} must be a u64.`);
  }
  return value.value;
}

export function readI128(value: xdr.ScVal, label: string): bigint {
  if (!(value instanceof xdr.ScValI128)) {
    throw new ScValDecodeError(`${label} must be an i128.`);
  }
  const { hi, lo } = value.value;
  if (typeof hi !== "bigint" || typeof lo !== "bigint") {
    throw new ScValDecodeError(`${label} must be an i128.`);
  }
  return (hi << 64n) + lo;
}

export function readBool(value: xdr.ScVal, label: string): boolean {
  if (!(value instanceof xdr.ScValBool) || typeof value.value !== "boolean") {
    throw new ScValDecodeError(`${label} must be a bool.`);
  }
  return value.value;
}

export function bytesToHex(bytes: Uint8Array): Hex32 {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("") as Hex32;
}

export function readBytes(value: xdr.ScVal, label: string): string {
  if (!(value instanceof xdr.ScValBytes)) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  const wrapped = value.value;
  if (wrapped === null || wrapped === undefined) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  const bytes = wrapped.value;
  if (!(bytes instanceof Uint8Array)) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  return bytesToHex(bytes);
}

export function readBytes32(value: xdr.ScVal, label: string): Hex32 {
  const hex = readBytes(value, label);
  if (hex.length !== 64) {
    throw new ScValDecodeError(`${label} must be 32 bytes.`);
  }
  return hex;
}

export function readAddress(value: xdr.ScVal, label: string): string {
  if (!(value instanceof xdr.ScValAddress)) {
    throw new ScValDecodeError(`${label} must be an address.`);
  }
  try {
    return Address.fromScVal(value).toString();
  } catch {
    throw new ScValDecodeError(`${label} is not a valid address.`);
  }
}

export function readVec(value: xdr.ScVal, label: string): xdr.ScVal[] {
  if (!(value instanceof xdr.ScValVec)) {
    throw new ScValDecodeError(`${label} must be a vec.`);
  }
  const items = value.value;
  if (!Array.isArray(items)) {
    throw new ScValDecodeError(`${label} must be a vec.`);
  }
  return items;
}

export function readMap(value: xdr.ScVal, label: string): Map<string, xdr.ScVal> {
  if (!(value instanceof xdr.ScValMap)) {
    throw new ScValDecodeError(`${label} must be a map.`);
  }
  const entries = value.value;
  if (!Array.isArray(entries)) {
    throw new ScValDecodeError(`${label} must be a map.`);
  }
  const out = new Map<string, xdr.ScVal>();
  for (const entry of entries) {
    out.set(readSymbol(entry.key, `${label} key`), entry.val);
  }
  return out;
}

export function needField(fields: Map<string, xdr.ScVal>, name: string): xdr.ScVal {
  const value = fields.get(name);
  if (!value) {
    throw new ScValDecodeError(`missing ${name}.`);
  }
  return value;
}
