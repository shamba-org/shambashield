export const DEFAULT_RETRY = {
  maxAttempts: 5,
  baseDelayMs: 1_000,
  maxDelayMs: 60_000,
} as const;

export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Retry a safe (idempotent or side-effect-free) task with capped
 * attempts and exponential backoff. No jitter: one worker retries one
 * job at a time at pilot scale. Throws the last error when attempts
 * run out.
 */
export async function withRetry<T>(
  task: () => Promise<T>,
  options: RetryOptions = DEFAULT_RETRY,
): Promise<T> {
  const { maxAttempts, baseDelayMs, maxDelayMs } = options;
  for (const [label, value] of [
    ["maxAttempts", maxAttempts],
    ["baseDelayMs", baseDelayMs],
    ["maxDelayMs", maxDelayMs],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`${label} must be a non-negative integer.`);
    }
  }
  if (maxAttempts < 1) {
    throw new RangeError("maxAttempts must be at least 1.");
  }
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      return await task();
    } catch (error) {
      if (attempt >= maxAttempts) {
        throw error;
      }
      await sleep(Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1)));
    }
  }
}
