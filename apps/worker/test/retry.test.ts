import { describe, expect, it } from "vitest";
import { withRetry } from "../src/lib/retry.ts";

const FAST = { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2 };

describe("withRetry", () => {
  it("returns the first success without retrying", async () => {
    let attempts = 0;
    const result = await withRetry(async () => {
      attempts += 1;
      return "ok";
    }, FAST);
    expect(result).toBe("ok");
    expect(attempts).toBe(1);
  });

  it("retries then returns a late success", async () => {
    let attempts = 0;
    const result = await withRetry(async () => {
      attempts += 1;
      if (attempts < 3) {
        throw new Error(`fail ${attempts}`);
      }
      return "late";
    }, FAST);
    expect(result).toBe("late");
    expect(attempts).toBe(3);
  });

  it("throws the last error when attempts run out", async () => {
    let attempts = 0;
    await expect(
      withRetry(async () => {
        attempts += 1;
        throw new Error(`fail ${attempts}`);
      }, FAST),
    ).rejects.toThrow("fail 3");
    expect(attempts).toBe(3);
  });

  it("validates its options", async () => {
    await expect(withRetry(async () => 1, { ...FAST, maxAttempts: 0 })).rejects.toThrow(
      RangeError,
    );
    await expect(withRetry(async () => 1, { ...FAST, baseDelayMs: -1 })).rejects.toThrow(
      RangeError,
    );
  });
});
