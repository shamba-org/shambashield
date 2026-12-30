import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function weatherEvaluateKey(batchId: string, evaluationTs: string): string {
  return idempotencyKey("weather", batchId, evaluationTs);
}

/**
 * Fetch CHIRPS and the check source, store raw snapshots and SHA-256 hashes,
 * check coverage, and compare totals against the batch threshold.
 */
export async function runWeatherEvaluate(_batchId: string): Promise<never> {
  throw new NotImplementedError("weather-evaluate job");
}
