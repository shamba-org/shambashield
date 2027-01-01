import { cleanupAuthAndWebhookRows, type CleanupResult, type Database } from "@shambashield/db";

/** Remove expired auth throttle and webhook signatures and enforce row caps. */
export async function runMaintenance(
  db: Database,
  now: Date = new Date(),
): Promise<CleanupResult> {
  return cleanupAuthAndWebhookRows(db, now);
}
