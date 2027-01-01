import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { posix, resolve, sep } from "node:path";
import {
  assertMmX100,
  isValidIanaTimeZone,
  parseMmToMmX100,
  type Hex32,
  type MmX100,
} from "@shambashield/shared";
import type { SeasonalRainfallQuery, SeasonalRainfallResult } from "./provider.ts";

/**
 * Versioned raw snapshot format. Operations prepares one file per
 * (source, grid cell, season) from the provider's authoritative daily
 * data. The adapter hashes the exact bytes it read, so the database
 * row always links back to auditable raw data.
 */
export const SNAPSHOT_FORMAT = "shambashield-weather-snapshot/1";

/** A season never spans more than a year. Longer ranges are rejected. */
const MAX_RANGE_DAYS = 400;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export interface SnapshotFile {
  format: string;
  source: string;
  datasetVersion: string;
  gridCellId: string;
  startDate: string;
  endDate: string;
  timezone: string;
  daily: Array<{ date: unknown; mm: unknown }>;
}

export class SnapshotError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SnapshotError";
  }
}

/** List every YYYY-MM-DD in a closed range, rejecting fake calendar dates. */
export function eachDateInRange(startDate: string, endDate: string): string[] {
  const start = parseCalendarDate(startDate, "startDate");
  const end = parseCalendarDate(endDate, "endDate");
  if (start > end) {
    throw new SnapshotError(`startDate ${startDate} is after endDate ${endDate}.`);
  }
  const days: string[] = [];
  for (let cursor = start; cursor <= end; cursor += DAY_MS) {
    days.push(new Date(cursor).toISOString().slice(0, 10));
  }
  if (days.length > MAX_RANGE_DAYS) {
    throw new SnapshotError(`date range exceeds ${MAX_RANGE_DAYS} days.`);
  }
  return days;
}

function parseCalendarDate(value: string, label: string): number {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    throw new SnapshotError(`${label} must be YYYY-MM-DD (got: ${value}).`);
  }
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (new Date(time).toISOString().slice(0, 10) !== value) {
    throw new SnapshotError(`${label} is not a real calendar date (got: ${value}).`);
  }
  return time;
}

export function validateWeatherQuery(query: SeasonalRainfallQuery): void {
  if (!query.gridCellId || query.gridCellId.trim() === "") {
    throw new SnapshotError("gridCellId must be non-empty.");
  }
  if (
    query.gridCellId.includes("/") ||
    query.gridCellId.includes("\\") ||
    query.gridCellId.includes("..")
  ) {
    throw new SnapshotError("gridCellId must not contain path separators.");
  }
  eachDateInRange(query.startDate, query.endDate);
  if (!isValidIanaTimeZone(query.timezone)) {
    throw new SnapshotError(`timezone is not a valid IANA name (got: ${query.timezone}).`);
  }
}

function resolveSnapshotPath(snapshotDir: string, source: string, query: SeasonalRainfallQuery): string {
  const root = resolve(snapshotDir);
  const file = resolve(root, source, query.gridCellId, `${query.startDate}_${query.endDate}.json`);
  if (file !== root && !file.startsWith(root + sep)) {
    throw new SnapshotError("snapshot path escapes the snapshot directory.");
  }
  return file;
}

export function parseDaily(
  daily: unknown,
  expectedDates: readonly string[],
): { values: MmX100[]; total: MmX100 } {
  if (!Array.isArray(daily)) {
    throw new SnapshotError("snapshot daily must be an array.");
  }
  const seen = new Set<string>();
  const byDate = new Map<string, MmX100>();
  for (const [index, row] of daily.entries()) {
    if (typeof row !== "object" || row === null) {
      throw new SnapshotError(`snapshot daily[${index}] must be an object.`);
    }
    const { date, mm } = row as { date: unknown; mm: unknown };
    if (typeof date !== "string" || !DATE_PATTERN.test(date)) {
      throw new SnapshotError(`snapshot daily[${index}].date must be YYYY-MM-DD.`);
    }
    if (typeof mm !== "string") {
      throw new SnapshotError(`snapshot daily[${index}].mm must be a decimal string.`);
    }
    if (seen.has(date)) {
      throw new SnapshotError(`snapshot has a duplicate day: ${date}.`);
    }
    seen.add(date);
    try {
      byDate.set(date, parseMmToMmX100(mm));
    } catch (error) {
      throw new SnapshotError(`snapshot daily ${date} has invalid rainfall: ${mm}.`, {
        cause: error,
      });
    }
  }
  const values: MmX100[] = [];
  let total = 0;
  for (const date of expectedDates) {
    const value = byDate.get(date);
    if (value === undefined) {
      throw new SnapshotError(`snapshot is missing day: ${date}.`);
    }
    values.push(value);
    total += value;
  }
  if (seen.size !== expectedDates.length) {
    throw new SnapshotError("snapshot has days outside the queried season.");
  }
  return { values, total: assertMmX100(total) };
}

export interface SnapshotReadOptions {
  snapshotDir: string;
  expectedSource: string;
  expectedDatasetVersion: string;
  query: SeasonalRainfallQuery;
}

/** Read, hash, and validate one raw snapshot file. */
export async function readSnapshotFile(
  options: SnapshotReadOptions,
): Promise<SeasonalRainfallResult> {
  const { snapshotDir, expectedSource, expectedDatasetVersion, query } = options;
  validateWeatherQuery(query);
  const file = resolveSnapshotPath(snapshotDir, expectedSource, query);
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch (error) {
    throw new SnapshotError(
      `snapshot file not found for ${expectedSource} ${query.gridCellId} ${query.startDate}..${query.endDate}.`,
      { cause: error },
    );
  }
  const rawSha256 = createHash("sha256").update(raw).digest("hex") as Hex32;
  let parsed: SnapshotFile;
  try {
    parsed = JSON.parse(raw.toString("utf8")) as SnapshotFile;
  } catch (error) {
    throw new SnapshotError("snapshot file is not valid JSON.", { cause: error });
  }
  if (parsed.format !== SNAPSHOT_FORMAT) {
    throw new SnapshotError(`snapshot format must be ${SNAPSHOT_FORMAT}.`);
  }
  if (parsed.source !== expectedSource) {
    throw new SnapshotError(`snapshot source ${parsed.source} does not match ${expectedSource}.`);
  }
  if (parsed.datasetVersion !== expectedDatasetVersion) {
    throw new SnapshotError(
      `snapshot dataset ${parsed.datasetVersion} does not match ${expectedDatasetVersion}.`,
    );
  }
  for (const field of ["gridCellId", "startDate", "endDate", "timezone"] as const) {
    if (parsed[field] !== query[field]) {
      throw new SnapshotError(`snapshot ${field} does not match the query.`);
    }
  }
  const expectedDates = eachDateInRange(query.startDate, query.endDate);
  const { values } = parseDaily(parsed.daily, expectedDates);
  return {
    source: expectedSource,
    datasetVersion: expectedDatasetVersion,
    dailyMmX100: values,
    expectedDays: expectedDates.length,
    observedDays: values.length,
    rawUri: posix.join(
      expectedSource,
      query.gridCellId,
      `${query.startDate}_${query.endDate}.json`,
    ),
    rawSha256,
    computedAt: new Date().toISOString(),
  };
}
