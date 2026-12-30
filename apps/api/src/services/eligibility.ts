import { NotImplementedError } from "@shambashield/shared";
import type { FarmerInput } from "@shambashield/shared";

/**
 * Validate coordinates, consent, payout wallet, duplicates, grid cell,
 * and overlapping batch rules before a farmer enters a batch.
 */
export async function assertFarmerEligible(
  _orgId: string,
  _input: FarmerInput,
): Promise<never> {
  throw new NotImplementedError("assertFarmerEligible");
}
