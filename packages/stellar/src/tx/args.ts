import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";

/**
 * Validated argument encoders for CoverPool invocations. These check
 * shapes and ranges only; contract rules stay enforced on chain.
 */

const U32_MAX = 0xffff_ffff;
const U64_MAX = (1n << 64n) - 1n;
const I128_MIN = -(1n << 127n);
const I128_MAX = (1n << 127n) - 1n;

export function argU32(value: number, label: string): xdr.ScVal {
  if (!Number.isInteger(value) || value < 0 || value > U32_MAX) {
    throw new RangeError(`${label} must be an unsigned 32-bit integer.`);
  }
  return nativeToScVal(value, { type: "u32" });
}

export function argU64(value: bigint, label: string): xdr.ScVal {
  if (typeof value !== "bigint" || value < 0n || value > U64_MAX) {
    throw new RangeError(`${label} must be an unsigned 64-bit integer.`);
  }
  return nativeToScVal(value, { type: "u64" });
}

export function argI128(value: bigint, label: string): xdr.ScVal {
  if (typeof value !== "bigint" || value < I128_MIN || value > I128_MAX) {
    throw new RangeError(`${label} must be a signed 128-bit integer.`);
  }
  return nativeToScVal(value, { type: "i128" });
}

export function argBool(value: boolean): xdr.ScVal {
  return nativeToScVal(value, { type: "bool" });
}

export function argAddress(address: string, label: string): xdr.ScVal {
  try {
    return Address.fromString(address).toScVal();
  } catch {
    throw new RangeError(`${label} must be a valid Stellar address.`);
  }
}

function hexToBytes(hex: string, bytes: number, label: string): Uint8Array {
  const pattern = new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`);
  if (!pattern.test(hex)) {
    throw new RangeError(`${label} must be ${bytes * 2} hex characters.`);
  }
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function argBytes32(hex: string, label: string): xdr.ScVal {
  return nativeToScVal(hexToBytes(hex, 32, label), { type: "bytes" });
}

export function argBytes64(hex: string, label: string): xdr.ScVal {
  return nativeToScVal(hexToBytes(hex, 64, label), { type: "bytes" });
}

export function argVec(items: xdr.ScVal[]): xdr.ScVal {
  return new xdr.ScValVec(items);
}

export function argMap(entries: Record<string, xdr.ScVal>): xdr.ScVal {
  // ScMap keys must be sorted; the host rejects unsorted maps.
  const list = Object.entries(entries)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(
      ([key, val]) =>
        new xdr.ScMapEntry({ key: nativeToScVal(key, { type: "symbol" }), val }),
    );
  return new xdr.ScValMap(list);
}
