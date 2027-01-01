import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, posix, resolve, sep } from "node:path";
import type { Hex32 } from "@shambashield/shared";
import type { SeasonalRainfallQuery, SeasonalRainfallResult } from "./provider.ts";
import {
  eachDateInRange,
  parseDaily,
  validateWeatherQuery,
} from "./snapshot-file.ts";

export class WeatherFetchError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "WeatherFetchError";
  }
}

export interface LiveWeatherOptions {
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface LiveSeasonalRequest extends LiveWeatherOptions {
  snapshotDir: string;
  source: string;
  datasetVersion: string;
  query: SeasonalRainfallQuery;
  raw: string;
  /** Map YYYY-MM-DD to a decimal millimetre string. Missing days stay absent. */
  daily: Map<string, string>;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const GRID_CELL_PATTERN = /^chirps-0\.05:(\d{1,4}):(\d{1,4})$/;

/** Center latitude and longitude for the API's 0.05-degree grid cell ID. */
export function gridCellCenter(gridCellId: string): { lat: number; lon: number } {
  const match = GRID_CELL_PATTERN.exec(gridCellId);
  if (!match) {
    throw new WeatherFetchError(
      `gridCellId ${gridCellId} is not chirps-0.05:<row>:<column>.`,
    );
  }
  const row = Number(match[1]);
  const column = Number(match[2]);
  if (row > 3_599 || column > 7_199) {
    throw new WeatherFetchError(`gridCellId ${gridCellId} is outside the 0.05 grid.`);
  }
  return {
    lat: -90 + (row + 0.5) / 20,
    lon: -180 + (column + 0.5) / 20,
  };
}

export async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { signal: controller.signal });
  } catch (error) {
    throw new WeatherFetchError(
      `request failed for ${new URL(url).host}.`,
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs: number,
): Promise<string> {
  const response = await fetchWithTimeout(fetchFn, url, timeoutMs);
  if (!response.ok) {
    throw new WeatherFetchError(
      `provider returned HTTP ${response.status} for ${new URL(url).host}.`,
    );
  }
  return response.text();
}

/**
 * Validate daily values, hash and archive the exact raw provider response,
 * and build the same result shape as snapshot-backed providers.
 */
export async function finalizeLiveSeasonal(
  request: LiveSeasonalRequest,
): Promise<SeasonalRainfallResult> {
  const {
    snapshotDir,
    source,
    datasetVersion,
    query,
    raw,
    daily,
  } = request;
  validateWeatherQuery(query);
  const expectedDates = eachDateInRange(query.startDate, query.endDate);
  const rows = [...daily.entries()].map(([date, mm]) => ({ date, mm }));
  const { values } = parseDaily(rows, expectedDates);

  const rawBuffer = Buffer.from(raw, "utf8");
  const rawSha256 = createHash("sha256").update(rawBuffer).digest("hex") as Hex32;
  const relativeRawUri = posix.join(
    "raw",
    source,
    query.gridCellId,
    `${query.startDate}_${query.endDate}.json`,
  );
  const root = resolve(snapshotDir);
  const file = resolve(root, relativeRawUri);
  if (file !== root && !file.startsWith(root + sep)) {
    throw new WeatherFetchError("raw snapshot path escapes the snapshot directory.");
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, rawBuffer);

  const now = request.now?.() ?? new Date();
  const result: SeasonalRainfallResult = {
    source,
    datasetVersion,
    dailyMmX100: values,
    expectedDays: expectedDates.length,
    observedDays: values.length,
    rawUri: relativeRawUri,
    rawSha256,
    computedAt: now.toISOString(),
  };
  return result;
}
