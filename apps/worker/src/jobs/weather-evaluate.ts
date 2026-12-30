import {
  assertMmX100,
  isDroughtTriggered,
  toLocalDateString,
  type MmX100,
} from "@shambashield/shared";
import { idempotencyKey } from "../lib/jobs.ts";
import { DEFAULT_RETRY, withRetry, type RetryOptions } from "../lib/retry.ts";
import { isCoverageComplete } from "../weather/coverage.ts";
import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "../weather/provider.ts";
import type { ObservationRole, ObservationRow, WeatherStore } from "../weather/store.ts";

export function weatherEvaluateKey(batchId: string, evaluationTs: string): string {
  return idempotencyKey("weather", batchId, evaluationTs);
}

export type WeatherEvaluateErrorCode =
  | "BATCH_NOT_FOUND"
  | "BATCH_NOT_ACTIVE"
  | "TOO_EARLY"
  | "PROVIDER_FAILED";

export class WeatherEvaluateError extends Error {
  readonly code: WeatherEvaluateErrorCode;

  constructor(code: WeatherEvaluateErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WeatherEvaluateError";
    this.code = code;
  }
}

export type EscalationReason = "coverage" | "disagreement" | "revision";

export interface WeatherEvaluateResult {
  batchId: string;
  primaryTotalMmX100: MmX100;
  checkTotalMmX100: MmX100;
  primaryTriggered: boolean;
  checkTriggered: boolean;
  outcomesAgree: boolean;
  escalated: boolean;
  escalationReason: EscalationReason | null;
  storedRoles: ObservationRole[];
}

export interface WeatherEvaluateDeps {
  store: WeatherStore;
  primary: WeatherProvider;
  check: WeatherProvider;
  retry?: RetryOptions;
  now?: () => Date;
}

function sumSeasonal(result: SeasonalRainfallResult): MmX100 {
  return assertMmX100(result.dailyMmX100.reduce((sum, day) => sum + day, 0));
}

function toRow(
  batchId: string,
  role: ObservationRole,
  result: SeasonalRainfallResult,
  total: MmX100,
  season: { gridCellId: string; seasonStart: Date; seasonEnd: Date },
): ObservationRow {
  return {
    batchId,
    role,
    source: result.source,
    gridCellId: season.gridCellId,
    seasonStart: season.seasonStart,
    seasonEnd: season.seasonEnd,
    rainfallMmX100: total,
    expectedDays: result.expectedDays,
    observedDays: result.observedDays,
    rawUri: result.rawUri,
    rawSha256: result.rawSha256,
    datasetVersion: result.datasetVersion,
    computedAt: new Date(result.computedAt),
  };
}

/**
 * Fetch primary and check rainfall for an active batch, store the
 * snapshots, and compare trigger outcomes. Escalation (incomplete
 * coverage, outcome disagreement, or a revised snapshot) is a result,
 * not a failure: the job stores its evidence and returns it for
 * operations review instead of proposing automatically.
 */
export async function runWeatherEvaluate(
  batchId: string,
  deps: WeatherEvaluateDeps,
): Promise<WeatherEvaluateResult> {
  const now = deps.now?.() ?? new Date();
  const retry = deps.retry ?? DEFAULT_RETRY;
  const batch = await deps.store.loadBatchForWeather(batchId);
  if (!batch) {
    throw new WeatherEvaluateError("BATCH_NOT_FOUND", `batch ${batchId} not found.`);
  }
  if (batch.status !== "active") {
    throw new WeatherEvaluateError(
      "BATCH_NOT_ACTIVE",
      `batch ${batchId} is ${batch.status}, not active.`,
    );
  }
  if (now < batch.evaluationTs) {
    throw new WeatherEvaluateError(
      "TOO_EARLY",
      `batch ${batchId} evaluates at ${batch.evaluationTs.toISOString()}.`,
    );
  }
  const query: SeasonalRainfallQuery = {
    gridCellId: batch.gridCellId,
    startDate: toLocalDateString(batch.seasonStart, batch.timezone),
    endDate: toLocalDateString(batch.seasonEnd, batch.timezone),
    timezone: batch.timezone,
  };
  const fetchSource = async (
    provider: WeatherProvider,
    role: ObservationRole,
  ): Promise<SeasonalRainfallResult> => {
    try {
      return await withRetry(() => provider.getSeasonalRainfall(query), retry);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new WeatherEvaluateError("PROVIDER_FAILED", `${role} source failed: ${detail}`, {
        cause: error,
      });
    }
  };
  const primaryResult = await fetchSource(deps.primary, "primary");
  const checkResult = await fetchSource(deps.check, "check");

  const primaryTotalMmX100 = sumSeasonal(primaryResult);
  const checkTotalMmX100 = sumSeasonal(checkResult);
  const primaryTriggered = isDroughtTriggered(primaryTotalMmX100, batch.thresholdMmX100);
  const checkTriggered = isDroughtTriggered(checkTotalMmX100, batch.thresholdMmX100);
  const outcomesAgree = primaryTriggered === checkTriggered;
  const base = {
    batchId,
    primaryTotalMmX100,
    checkTotalMmX100,
    primaryTriggered,
    checkTriggered,
    outcomesAgree,
  };

  const existing = await deps.store.loadObservations(batchId);
  const pairs: Array<[ObservationRole, SeasonalRainfallResult, MmX100]> = [
    ["primary", primaryResult, primaryTotalMmX100],
    ["check", checkResult, checkTotalMmX100],
  ];
  for (const [role, result] of pairs) {
    const prior = existing.find((row) => row.role === role && row.source === result.source);
    if (prior && prior.rawSha256 !== result.rawSha256) {
      return { ...base, escalated: true, escalationReason: "revision", storedRoles: [] };
    }
  }

  const fresh = pairs.filter(([role, result]) => {
    const prior = existing.find((row) => row.role === role && row.source === result.source);
    return !prior;
  });
  await deps.store.saveObservations(
    fresh.map(([role, result, total]) => toRow(batchId, role, result, total, batch)),
  );
  const storedRoles = fresh.map(([role]) => role);

  if (!isCoverageComplete(primaryResult) || !isCoverageComplete(checkResult)) {
    return { ...base, escalated: true, escalationReason: "coverage", storedRoles };
  }
  if (!outcomesAgree) {
    return { ...base, escalated: true, escalationReason: "disagreement", storedRoles };
  }
  return { ...base, escalated: false, escalationReason: null, storedRoles };
}
