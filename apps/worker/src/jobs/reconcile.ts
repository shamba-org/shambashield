import { NotImplementedError } from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";

export function reconcileKey(hour: string): string {
  return idempotencyKey("reconcile", hour);
}

/** Compare chain balance, reserved liability, and database paid/pending values. */
export async function runReconcile(): Promise<never> {
  throw new NotImplementedError("reconcile job");
}
