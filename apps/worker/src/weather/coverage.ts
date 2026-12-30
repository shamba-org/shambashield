import type { SeasonalRainfallResult } from "./provider.ts";

/** Missing, partial, or extra days block the automatic proposal path. */
export function isCoverageComplete(result: SeasonalRainfallResult): boolean {
  return (
    Number.isInteger(result.expectedDays) &&
    result.expectedDays > 0 &&
    result.observedDays === result.expectedDays &&
    result.dailyMmX100.length === result.expectedDays
  );
}

export function assertCoverageComplete(result: SeasonalRainfallResult): void {
  if (!isCoverageComplete(result)) {
    throw new Error("Weather data coverage is incomplete. Do not propose automatically.");
  }
}
