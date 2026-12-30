import { describe, expect, it } from "vitest";
import { assertCoverageComplete, isCoverageComplete } from "../src/weather/coverage.ts";
import type { SeasonalRainfallResult } from "../src/weather/provider.ts";

const complete: SeasonalRainfallResult = {
  source: "test",
  datasetVersion: "v1",
  dailyMmX100: [100, 200, 300],
  expectedDays: 3,
  observedDays: 3,
  rawUri: "test://snapshot",
  rawSha256: "0".repeat(64),
  computedAt: "2026-01-01T00:00:00.000Z",
};

describe("weather coverage", () => {
  it("accepts a complete season", () => {
    expect(isCoverageComplete(complete)).toBe(true);
    expect(() => assertCoverageComplete(complete)).not.toThrow();
  });

  it("rejects a missing day or partial day", () => {
    expect(isCoverageComplete({ ...complete, observedDays: 2 })).toBe(false);
    expect(isCoverageComplete({ ...complete, dailyMmX100: [100, 200] })).toBe(false);
    expect(() => assertCoverageComplete({ ...complete, observedDays: 2 })).toThrow(
      "Weather data coverage is incomplete",
    );
  });
});
