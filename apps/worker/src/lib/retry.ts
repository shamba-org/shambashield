import { NotImplementedError } from "@shambashield/shared";

export const DEFAULT_RETRY = {
  maxAttempts: 5,
  baseDelayMs: 1_000,
  maxDelayMs: 60_000,
} as const;

/** Retry a safe task with capped attempts and backoff. */
export async function withRetry<T>(_task: () => Promise<T>): Promise<T> {
  throw new NotImplementedError("withRetry");
}
