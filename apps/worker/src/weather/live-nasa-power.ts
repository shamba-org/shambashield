import type { SeasonalRainfallQuery, SeasonalRainfallResult, WeatherProvider } from "./provider.ts";
import {
  NASA_POWER_DATASET_VERSION,
  NASA_POWER_SOURCE,
} from "./nasa-power.ts";
import {
  fetchText,
  finalizeLiveSeasonal,
  gridCellCenter,
  WeatherFetchError,
  type LiveWeatherOptions,
} from "./live-common.ts";
import { validateWeatherQuery } from "./snapshot-file.ts";

export const NASA_POWER_API_URL = "https://power.larc.nasa.gov/api/temporal/daily/point";

export interface LiveNasaPowerOptions extends LiveWeatherOptions {
  baseUrl?: string;
}

function compactDate(value: string): string {
  return value.replaceAll("-", "");
}

/** Parse PRECTOTCORR values as decimal text from the raw POWER JSON. */
function parsePowerRaw(raw: string): Map<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new WeatherFetchError("NASA POWER response is not JSON.", { cause: error });
  }
  const header = (parsed as { header?: { fill_value?: unknown } }).header;
  const fillValue = typeof header?.fill_value === "number" ? String(header.fill_value) : "-999";
  const block = /"PRECTOTCORR"\s*:\s*\{([^}]*)\}/.exec(raw);
  const blockBody = block?.[1];
  if (!blockBody) {
    throw new WeatherFetchError("NASA POWER response has no PRECTOTCORR values.");
  }
  const values = new Map<string, string>();
  for (const match of blockBody.matchAll(
    /"(\d{4})(\d{2})(\d{2})"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
  )) {
    const [, year, month, day, mm] = match;
    if (!year || !month || !day || !mm) {
      throw new WeatherFetchError("NASA POWER returned an unparseable daily row.");
    }
    const date = `${year}-${month}-${day}`;
    // Fill values mark missing days; leave them absent so coverage fails.
    if (mm === fillValue || mm.startsWith("-999")) {
      continue;
    }
    if (values.has(date)) {
      throw new WeatherFetchError(`NASA POWER returned a duplicate day: ${date}.`);
    }
    values.set(date, mm);
  }
  if (values.size === 0) {
    throw new WeatherFetchError("NASA POWER returned no valid daily precipitation.");
  }
  return values;
}

/** Fetch NASA POWER daily precipitation live for one grid cell. */
export function createLiveNasaPowerProvider(
  snapshotDir: string,
  options: LiveNasaPowerOptions = {},
): WeatherProvider {
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const baseUrl = options.baseUrl ?? NASA_POWER_API_URL;

  return {
    source: NASA_POWER_SOURCE,
    async getSeasonalRainfall(query): Promise<SeasonalRainfallResult> {
      validateWeatherQuery(query);
      const { lat, lon } = gridCellCenter(query.gridCellId);
      const params = new URLSearchParams({
        parameters: "PRECTOTCORR",
        community: "AG",
        latitude: String(lat),
        longitude: String(lon),
        start: compactDate(query.startDate),
        end: compactDate(query.endDate),
        format: "JSON",
        "time-standard": "UTC",
      });
      const raw = await fetchText(
        fetchFn,
        `${baseUrl}?${params.toString()}`,
        timeoutMs,
      );
      const daily = parsePowerRaw(raw);
      return finalizeLiveSeasonal({
        snapshotDir,
        source: NASA_POWER_SOURCE,
        datasetVersion: NASA_POWER_DATASET_VERSION,
        query,
        raw,
        daily,
        timeoutMs,
        now: options.now,
      });
    },
  };
}
