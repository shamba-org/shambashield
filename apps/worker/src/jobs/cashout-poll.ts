import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function cashoutPollKey(batchId: string): string {
  return idempotencyKey("cashout-poll", batchId);
}

/** Poll and update cash-out status. Record reversals without reusing the claim. */
export async function runCashoutPoll(_batchId: string): Promise<never> {
  throw new NotImplementedError("cashout-poll job");
}
