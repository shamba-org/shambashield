import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function oracleProposeKey(batchId: string): string {
  return idempotencyKey("proposal", batchId);
}

/** Collect two of three oracle signatures and submit one proposal. */
export async function runOraclePropose(_batchId: string): Promise<never> {
  throw new NotImplementedError("oracle-propose job");
}
