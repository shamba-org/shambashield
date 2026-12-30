import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function finalizeReadyKey(batchId: string): string {
  return idempotencyKey("finalize", batchId);
}

/** Submit `finalize_batch` after the 48-hour challenge window closes. */
export async function runFinalizeReady(_batchId: string): Promise<never> {
  throw new NotImplementedError("finalize-ready job");
}
