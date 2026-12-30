import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function alertUnresolvedKey(batchId: string, state: string): string {
  return idempotencyKey("alert", batchId, state);
}

/** Alert operations about stalled batches, low keeper XLM, or open exceptions. */
export async function runAlertUnresolved(): Promise<never> {
  throw new NotImplementedError("alert-unresolved job");
}
