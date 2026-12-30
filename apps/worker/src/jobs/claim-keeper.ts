import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function claimKeeperKey(enrollmentId: string): string {
  return idempotencyKey("claim", enrollmentId);
}

/**
 * Submit valid claims for a triggered batch.
 * Check database and chain claim markers before submit. Simulate first.
 */
export async function runClaimKeeper(_batchId: string): Promise<never> {
  throw new NotImplementedError("claim-keeper job");
}
