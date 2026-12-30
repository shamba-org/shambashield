import { NotImplementedError } from "@shambashield/shared";
import type { Hex32 } from "@shambashield/shared";

export interface PayoutEntry {
  farmerId: string;
  wallet: string;
  payoutAmountStroops: bigint;
}

export interface PayoutTree {
  root: Hex32;
  proofs: Map<string, Hex32[]>;
}

/**
 * Build the payout list and Merkle tree inside one database transaction.
 * Reject duplicate wallets and keep the batch payout list frozen after submit.
 */
export async function buildPayoutTree(
  _batchId: bigint,
  _entries: readonly PayoutEntry[],
): Promise<PayoutTree> {
  throw new NotImplementedError("buildPayoutTree");
}
