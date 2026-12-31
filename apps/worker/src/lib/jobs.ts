/** Job names. Keep stable for pg-boss queue records. */
export const JOB_NAMES = {
  weatherEvaluate: "weather-evaluate",
  oraclePropose: "oracle-propose",
  finalizeReady: "finalize-ready",
  chainSync: "chain-sync",
  claimKeeper: "claim-keeper",
  cashoutSubmit: "cashout-submit",
  cashoutPoll: "cashout-poll",
  reconcile: "reconcile",
  alertUnresolved: "alert-unresolved",
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

export type JobHandlers = Record<JobName, (data: unknown) => Promise<unknown>>;

/** Build a deterministic idempotency key from non-empty parts. */
export function idempotencyKey(...parts: readonly string[]): string {
  if (parts.length === 0 || parts.some((part) => part.trim() === "")) {
    throw new Error("Idempotency key parts must be non-empty.");
  }
  return parts.join(":");
}
