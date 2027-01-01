import { MAX_PROOF_DEPTH, MERKLE_LEAF_DOMAIN } from "./constants.ts";

/** SHA-256 digest as 64 lowercase hex characters. */
export type Hex32 = string;

const HEX32_PATTERN = /^[0-9a-f]{64}$/;
const I128_MIN = -(1n << 127n);
const I128_MAX = (1n << 127n) - 1n;
const I128_MOD = 1n << 128n;

export function isHex32(value: string): value is Hex32 {
  return HEX32_PATTERN.test(value);
}

export function assertHex32(value: string, label = "hash"): Hex32 {
  if (!isHex32(value)) {
    throw new RangeError(`${label} must be 64 lowercase hex characters.`);
  }
  return value;
}

function hexToBytes(hex: Hex32): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): Hex32 {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(data: Uint8Array): Promise<Hex32> {
  const copy = new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return bytesToHex(new Uint8Array(digest));
}

function encodeI128BE(value: bigint): Uint8Array<ArrayBuffer> {
  if (value < I128_MIN || value > I128_MAX) {
    throw new RangeError("payoutAmountStroops must fit in a signed 128-bit integer.");
  }
  const out = new Uint8Array(new ArrayBuffer(16));
  let remaining = value < 0n ? value + I128_MOD : value;
  for (let i = 15; i >= 0; i -= 1) {
    out[i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return out;
}

function concatBytes(...parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export interface MerkleLeafInput {
  /** Off-chain batch UUID as 32 bytes (dashes stripped). Known before registration. */
  batchUuid: Uint8Array;
  walletBytes: Uint8Array;
  payoutAmountStroops: bigint;
}

/**
 * Leaf preimage: 0x00 || "SHAMBA_LEAF_V1" || batch_uuid_32_bytes || wallet_32_bytes || payout_be_i128.
 * batch_uuid_32_bytes is the 16 UUID bytes followed by 16 zero bytes.
 */
export function encodeLeafPreimage(input: MerkleLeafInput): Uint8Array<ArrayBuffer> {
  if (input.batchUuid.length !== 32) {
    throw new RangeError("batchUuid must be 32 bytes.");
  }
  if (input.walletBytes.length !== 32) {
    throw new RangeError("walletBytes must be 32 bytes.");
  }
  const domain = new TextEncoder().encode(MERKLE_LEAF_DOMAIN);
  return concatBytes(
    Uint8Array.of(0x00),
    domain,
    input.batchUuid,
    input.walletBytes,
    encodeI128BE(input.payoutAmountStroops),
  );
}

/**
 * Parse an off-chain batch UUID into the 32 leaf bytes: the 16 UUID bytes
 * followed by 16 zero bytes. Rejects the zero UUID.
 */
export function uuidToLeafBytes(batchId: string): Uint8Array<ArrayBuffer> {
  const hex = batchId.replaceAll("-", "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) {
    throw new RangeError("batchId must be a UUID.");
  }
  if (/^0{32}$/.test(hex)) {
    throw new RangeError("batchId must not be the zero UUID.");
  }
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 16; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** The 32 leaf bytes as 64 hex characters, for transaction arguments. */
export function uuidToLeafHex(batchId: string): string {
  return Array.from(uuidToLeafBytes(batchId), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function hashLeaf(input: MerkleLeafInput): Promise<Hex32> {
  return sha256(encodeLeafPreimage(input));
}

/** Node hash: SHA-256(0x01 || min(left, right) || max(left, right)). */
export async function hashNode(left: Hex32, right: Hex32): Promise<Hex32> {
  assertHex32(left, "left");
  assertHex32(right, "right");
  const [first, second] = left < right ? [left, right] : [right, left];
  return sha256(concatBytes(Uint8Array.of(0x01), hexToBytes(first), hexToBytes(second)));
}

/** Fold a proof from the leaf to the root. Sorted pairs remove proof direction. */
export async function computeMerkleRoot(
  leaf: Hex32,
  proof: readonly Hex32[],
): Promise<Hex32> {
  assertHex32(leaf, "leaf");
  if (proof.length > MAX_PROOF_DEPTH) {
    throw new RangeError(`Merkle proof depth cannot exceed ${MAX_PROOF_DEPTH}.`);
  }
  let current = leaf;
  for (const sibling of proof) {
    current = await hashNode(current, sibling);
  }
  return current;
}

export interface MerkleProofInput {
  leaf: Hex32;
  proof: readonly Hex32[];
  root: Hex32;
}

export async function verifyMerkleProof(input: MerkleProofInput): Promise<boolean> {
  const computed = await computeMerkleRoot(input.leaf, input.proof);
  return computed === assertHex32(input.root, "root");
}

export interface MerkleTree {
  /** Root hash of the tree. */
  root: Hex32;
  /** Leaf hashes in input order. */
  leaves: Hex32[];
  /** Nodes by level. Level 0 is the leaves; the last level is the root. */
  levels: Hex32[][];
  /** Proof for each leaf, aligned with `leaves`. */
  proofs: Hex32[][];
}

/**
 * Build a payout Merkle tree and one proof per leaf.
 *
 * Odd-node rule: duplicate the last node at that level. The duplicated node is
 * its own sibling, so the proof includes the node hash itself at that level.
 */
export async function buildMerkleTree(
  inputs: readonly MerkleLeafInput[],
): Promise<MerkleTree> {
  if (inputs.length === 0) {
    throw new RangeError("Merkle tree needs at least one leaf.");
  }
  const leaves = await Promise.all(inputs.map(hashLeaf));
  const levels: Hex32[][] = [leaves];

  while (true) {
    const previous = levels[levels.length - 1];
    if (previous === undefined) {
      throw new RangeError("Merkle tree level is missing.");
    }
    if (previous.length <= 1) {
      break;
    }
    const next: Hex32[] = [];
    for (let i = 0; i < previous.length; i += 2) {
      const left = previous[i];
      if (left === undefined) {
        throw new RangeError("Merkle tree node is missing.");
      }
      const right = i + 1 < previous.length ? (previous[i + 1] ?? left) : left;
      next.push(await hashNode(left, right));
    }
    levels.push(next);
  }

  const proofs: Hex32[][] = leaves.map((_, leafIndex) => {
    const proof: Hex32[] = [];
    let index = leafIndex;
    for (let level = 0; level < levels.length - 1; level += 1) {
      const nodes = levels[level];
      if (nodes === undefined) {
        throw new RangeError("Merkle tree level is missing.");
      }
      const siblingIndex = index % 2 === 0 ? index + 1 : index - 1;
      const sibling = siblingIndex < nodes.length ? nodes[siblingIndex] : nodes[index];
      if (sibling === undefined) {
        throw new RangeError("Merkle proof sibling is missing.");
      }
      proof.push(sibling);
      index = Math.floor(index / 2);
    }
    if (proof.length > MAX_PROOF_DEPTH) {
      throw new RangeError(`Merkle proof depth cannot exceed ${MAX_PROOF_DEPTH}.`);
    }
    return proof;
  });

  const topLevel = levels[levels.length - 1];
  const root = topLevel?.[0];
  if (root === undefined) {
    throw new RangeError("Merkle root is missing.");
  }
  return { root, leaves, levels, proofs };
}
