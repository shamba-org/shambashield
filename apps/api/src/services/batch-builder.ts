import {
  buildMerkleTree,
  hashLeaf,
  isHex32,
  MAX_BATCH_SIZE,
  verifyMerkleProof,
  type Hex32,
} from "@shambashield/shared";
import { accountAddressToBytes } from "@shambashield/stellar";

export interface PayoutEntry {
  farmerId: string;
  wallet: string;
  payoutAmountStroops: bigint;
}

export interface PayoutTree {
  root: Hex32;
  leaves: Map<string, Hex32>;
  proofs: Map<string, Hex32[]>;
}

/**
 * Local preview leaf batch ID. A real payout leaf must use the on-chain batch ID.
 * Before Testnet registration exists, derive a deterministic temporary u64 from
 * the off-chain batch UUID so local proofs can be checked.
 */
export function localPreviewBatchId(batchId: string): bigint {
  const hex = batchId.replaceAll("-", "").slice(0, 16);
  if (!/^[0-9a-fA-F]{16}$/.test(hex)) {
    throw new RangeError("Batch ID must start with 16 hexadecimal characters.");
  }
  const value = BigInt(`0x${hex}`);
  return value === 0n ? 1n : value;
}

/**
 * Build the payout list and Merkle tree inside one database transaction.
 * Reject duplicate wallets and keep the batch payout list frozen after submit.
 */
export interface PayoutProofCheck {
  batchId: bigint;
  wallet: string;
  payoutAmountStroops: bigint;
  leafHash: string;
  proof: readonly string[];
  root: string;
}

/**
 * Check a payout proof against the wallet, amount, and batch ID that define its leaf.
 * A proof over an unrelated stored leaf hash must not count as valid.
 */
export async function verifyPayoutProof(input: PayoutProofCheck): Promise<boolean> {
  const leafHash = input.leafHash;
  const root = input.root;
  if (!isHex32(leafHash) || !isHex32(root)) {
    return false;
  }
  const proof: Hex32[] = [];
  for (const hash of input.proof) {
    if (!isHex32(hash)) {
      return false;
    }
    proof.push(hash);
  }
  try {
    const expectedLeaf = await hashLeaf({
      batchId: input.batchId,
      walletBytes: accountAddressToBytes(input.wallet),
      payoutAmountStroops: input.payoutAmountStroops,
    });
    if (expectedLeaf !== leafHash) {
      return false;
    }
    return await verifyMerkleProof({ leaf: expectedLeaf, proof, root });
  } catch {
    return false;
  }
}

export async function buildPayoutTree(
  batchId: bigint,
  entries: readonly PayoutEntry[],
): Promise<PayoutTree> {
  if (entries.length === 0) {
    throw new RangeError("Payout list needs at least one entry.");
  }
  if (entries.length > MAX_BATCH_SIZE) {
    throw new RangeError(`Payout list cannot exceed ${MAX_BATCH_SIZE} entries.`);
  }

  const farmerIds = new Set<string>();
  const wallets = new Set<string>();
  for (const entry of entries) {
    if (farmerIds.has(entry.farmerId)) {
      throw new RangeError("Payout list has a duplicate farmer.");
    }
    if (wallets.has(entry.wallet)) {
      throw new RangeError("Payout list has a duplicate payout wallet.");
    }
    if (entry.payoutAmountStroops <= 0n) {
      throw new RangeError("Payout amount must be greater than zero.");
    }
    farmerIds.add(entry.farmerId);
    wallets.add(entry.wallet);
  }

  const inputs = entries.map((entry) => ({
    batchId,
    walletBytes: accountAddressToBytes(entry.wallet),
    payoutAmountStroops: entry.payoutAmountStroops,
  }));
  const tree = await buildMerkleTree(inputs);

  const leaves = new Map<string, Hex32>();
  const proofs = new Map<string, Hex32[]>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const leaf = tree.leaves[i];
    const proof = tree.proofs[i];
    if (entry === undefined || leaf === undefined || proof === undefined) {
      throw new Error("Merkle tree is missing a payout entry.");
    }
    leaves.set(entry.farmerId, leaf);
    proofs.set(entry.farmerId, proof);
  }

  return { root: tree.root, leaves, proofs };
}
