import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";
import {
  CHIRPS_DATASET_VERSION,
  CHIRPS_SOURCE,
} from "./chirps.ts";
import {
  fetchText,
  finalizeLiveSeasonal,
  gridCellCenter,
  WeatherFetchError,
  type LiveWeatherOptions,
} from "./live-common.ts";
import { validateWeatherQuery } from "./snapshot-file.ts";

export const CLIMATESERV_BASE_URL = "https://climateserv.servirglobal.net/api/";
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_MAX_POLLS = 30;

export interface LiveChirpsOptions extends LiveWeatherOptions {
  pollIntervalMs?: number;
  maxPolls?: number;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
}

function sleepDefault(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function toUsDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${month}/${day}/${year}`;
}

function pointPolygon(lat: number, lon: number): string {
  const d = 0.001;
  const ring = [
    [lon - d, lat - d],
    [lon + d, lat - d],
    [lon + d, lat + d],
    [lon - d, lat + d],
    [lon - d, lat - d],
  ];
  return JSON.stringify({ type: "Polygon", coordinates: [ring] });
}

async function submitRequest(
  query: SeasonalRainfallQuery,
  baseUrl: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<string> {
  const { lat, lon } = gridCellCenter(query.gridCellId);
  const params = new URLSearchParams({
    datatype: "0",
    begintime: toUsDate(query.startDate),
    endtime: toUsDate(query.endDate),
    intervaltype: "0",
    operationtype: "5",
    isZip_CurrentDataType: "false",
    geometry: pointPolygon(lat, lon),
  });
  const raw = await fetchText(
    fetchFn,
    `${baseUrl}submitDataRequest/?${params.toString()}`,
    timeoutMs,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new WeatherFetchError("ClimateSERV submit response is not JSON.", { cause: error });
  }
  const jobId = Array.isArray(parsed) ? parsed[0] : null;
  if (typeof jobId !== "string" || !/^[0-9a-f-]{36}$/i.test(jobId)) {
    throw new WeatherFetchError("ClimateSERV did not return a job ID.");
  }
  return jobId;
}

async function waitForJob(
  jobId: string,
  baseUrl: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  pollIntervalMs: number,
  maxPolls: number,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  for (let poll = 0; poll < maxPolls; poll += 1) {
    if (poll > 0) {
      await sleep(pollIntervalMs);
    }
    const raw = await fetchText(
      fetchFn,
      `${baseUrl}getDataRequestProgress/?id=${encodeURIComponent(jobId)}`,
      timeoutMs,
    );
    let progress: unknown;
    try {
      progress = JSON.parse(raw);
    } catch (error) {
      throw new WeatherFetchError("ClimateSERV progress response is not JSON.", { cause: error });
    }
    const value = Array.isArray(progress) ? Number(progress[0]) : Number.NaN;
    if (!Number.isFinite(value) || value < 0) {
      throw new WeatherFetchError("ClimateSERV reported a failed job.");
    }
    if (value >= 100) {
      return;
    }
  }
  throw new WeatherFetchError("ClimateSERV job did not finish before the poll limit.");
}

/**
 * Parse daily CHIRPS values from a ClimateSERV getDataFromRequest response.
 * Reads rainfall tokens as decimal text, not binary floating point.
 */
function parseClimateServRaw(raw: string, query: SeasonalRainfallQuery): Map<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new WeatherFetchError("ClimateSERV data response is not JSON.", { cause: error });
  }
  const data = (parsed as { data?: unknown }).data;
  if (!Array.isArray(data)) {
    throw new WeatherFetchError("ClimateSERV data response has no data array.");
  }
  const values = new Map<string, string>();
  const pattern =
    /"epochTime"\s*:\s*(\d+)[^{}]*?"value"\s*:\s*\{\s*"avg"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  let matched = 0;
  for (const match of raw.matchAll(pattern)) {
    matched += 1;
    const [, epoch, mm] = match;
    if (!epoch || !mm) {
      throw new WeatherFetchError("ClimateSERV returned an unparseable daily row.");
    }
    const ms = Number(epoch) * 1000;
    if (!Number.isFinite(ms)) {
      throw new WeatherFetchError("ClimateSERV returned an invalid epoch time.");
    }
    const date = new Date(ms).toISOString().slice(0, 10);
    if (values.has(date)) {
      throw new WeatherFetchError(`ClimateSERV returned a duplicate day: ${date}.`);
    }
    if (mm.startsWith("-")) {
      throw new WeatherFetchError(`ClimateSERV returned invalid rainfall for ${date}: ${mm}.`);
    }
    values.set(date, mm);
  }
  if (matched !== data.length) {
    throw new WeatherFetchError(
      `ClimateSERV returned ${data.length} days but only ${matched} could be parsed.`,
    );
  }
  if (values.size === 0) {
    throw new WeatherFetchError(
      `CHIRPS did not return daily data for ${query.startDate}..${query.endDate}.`,
    );
  }
  return values;
}

/** Fetch CHIRPS daily rainfall live from the ClimateSERV API. */
export function createLiveChirpsProvider(
  snapshotDir: string,
  options: LiveChirpsOptions = {},
): WeatherProvider {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const baseUrl = options.baseUrl ?? CLIMATESERV_BASE_URL;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
  const sleep = options.sleep ?? sleepDefault;

  return {
    source: CHIRPS_SOURCE,
    async getSeasonalRainfall(query): Promise<SeasonalRainfallResult> {
      validateWeatherQuery(query);
      const jobId = await submitRequest(query, baseUrl, fetchFn, timeoutMs);
      await waitForJob(
        jobId,
        baseUrl,
        fetchFn,
        timeoutMs,
        pollIntervalMs,
        maxPolls,
        sleep,
      );
      const raw = await fetchText(
        fetchFn,
        `${baseUrl}getDataFromRequest/?id=${encodeURIComponent(jobId)}`,
        timeoutMs,
      );
      const daily = parseClimateServRaw(raw, query);
      return finalizeLiveSeasonal({
        snapshotDir,
        source: CHIRPS_SOURCE,
        datasetVersion: CHIRPS_DATASET_VERSION,
        query,
        raw,
        daily,
        timeoutMs,
        now: options.now,
      });
    },
  };
}
