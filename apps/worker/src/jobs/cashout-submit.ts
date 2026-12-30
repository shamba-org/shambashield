import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function cashoutSubmitKey(claimId: string): string {
  return idempotencyKey("cashout", claimId);
}

/** Create one anchor cash-out request after a confirmed on-chain claim. */
export async function runCashoutSubmit(_claimId: string): Promise<never> {
  throw new NotImplementedError("cashout-submit job");
}
