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
  maintenance: "maintenance",
  reencryptPii: "reencrypt-pii",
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

export interface SweepOutcome {
  processed: number;
  failed: number;
}

/**
 * Run one async task per id, isolating failures. One poison batch or
 * claim must never block the rest of the sweep. Failures are logged
 * as JSON lines so the runtime record keeps every error.
 */
export async function sweepIds(
  job: string,
  ids: readonly string[],
  run: (id: string) => Promise<unknown>,
): Promise<SweepOutcome> {
  let failed = 0;
  for (const id of ids) {
    try {
      await run(id);
    } catch (error) {
      failed += 1;
      console.error(
        JSON.stringify({
          level: "error",
          service: "worker",
          job,
          id,
          err: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
        }),
      );
    }
  }
  return { processed: ids.length, failed };
}
