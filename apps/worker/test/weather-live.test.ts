import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SeasonalRainfallQuery } from "../src/weather/provider.ts";
import {
  CHIRPS_DATASET_VERSION,
  createChirpsProvider,
} from "../src/weather/chirps.ts";
import {
  createLiveChirpsProvider,
} from "../src/weather/live-chirps.ts";
import {
  createLiveNasaPowerProvider,
} from "../src/weather/live-nasa-power.ts";
import {
  NASA_POWER_DATASET_VERSION,
  createNasaPowerProvider,
} from "../src/weather/nasa-power.ts";

const QUERY: SeasonalRainfallQuery = {
  gridCellId: "chirps-0.05:1830:4344",
  startDate: "2026-03-01",
  endDate: "2026-03-03",
  timezone: "Africa/Nairobi",
};

let dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs) {
    await rm(dir, { recursive: true, force: true });
  }
  dirs = [];
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "shamba-live-weather-"));
  dirs.push(dir);
  return dir;
}

function response(raw: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => raw,
  } as Response;
}

function fetchSequence(responses: Response[]): typeof fetch {
  let index = 0;
  return (async () => {
    const next = responses[index];
    index += 1;
    if (!next) {
      throw new Error("unexpected fetch call");
    }
    return next;
  }) as unknown as typeof fetch;
}

function climateServData(days: Array<[number, string]>): string {
  return JSON.stringify({
    data: days.map(([day, mm]) => ({
      year: 2026,
      month: 3,
      day,
      date: `03/0${day}/2026`,
      epochTime: Date.UTC(2026, 2, day) / 1000,
      value: { avg: Number(mm) },
      raw_value: Number(mm),
      NaN: 0,
      isodate: `03/0${day}/2026`,
    })),
  });
}

describe("live CHIRPS provider", () => {
  it("submits, polls, hashes the raw response, and stores a snapshot", async () => {
    const dir = await tempDir();
    const raw = climateServData([
      [1, "1.50"],
      [2, "0.00"],
      [3, "12.34"],
    ]);
    const fetchFn = fetchSequence([
      response('["11111111-1111-4111-8111-111111111111"]'),
      response("[100.0]"),
      response(raw),
    ]);
    const provider = createLiveChirpsProvider(dir, {
      fetchFn,
      pollIntervalMs: 1,
      maxPolls: 2,
      sleep: async () => {},
      now: () => new Date("2026-04-01T00:00:00Z"),
    });

    const result = await provider.getSeasonalRainfall(QUERY);
    expect(result).toMatchObject({
      source: "chirps",
      datasetVersion: CHIRPS_DATASET_VERSION,
      expectedDays: 3,
      observedDays: 3,
      dailyMmX100: [150, 0, 1234],
      rawSha256: createHash("sha256").update(raw).digest("hex"),
      rawUri: "raw/chirps/chirps-0.05:1830:4344/2026-03-01_2026-03-03.json",
      computedAt: "2026-04-01T00:00:00.000Z",
    });
    await expect(
      readFile(join(dir, result.rawUri), "utf8"),
    ).resolves.toBe(raw);

    // The archived raw response is not the snapshot-file format.
    await expect(
      createChirpsProvider(dir).getSeasonalRainfall(QUERY),
    ).rejects.toThrow(/snapshot file not found/i);
  });

  it("fails when a day is missing instead of filling zero", async () => {
    const dir = await tempDir();
    const raw = climateServData([
      [1, "1.50"],
      [3, "12.34"],
    ]);
    const fetchFn = fetchSequence([
      response('["11111111-1111-4111-8111-111111111111"]'),
      response("[100.0]"),
      response(raw),
    ]);
    await expect(
      createLiveChirpsProvider(dir, {
        fetchFn,
        sleep: async () => {},
      }).getSeasonalRainfall(QUERY),
    ).rejects.toThrow(/missing day: 2026-03-02/);
  });

  it("fails when the provider returns no granules", async () => {
    const dir = await tempDir();
    const fetchFn = fetchSequence([
      response('["11111111-1111-4111-8111-111111111111"]'),
      response("[100.0]"),
      response(JSON.stringify({ data: [] })),
    ]);
    await expect(
      createLiveChirpsProvider(dir, {
        fetchFn,
        sleep: async () => {},
      }).getSeasonalRainfall(QUERY),
    ).rejects.toThrow(/did not return daily data/);
  });
});

describe("live NASA POWER provider", () => {
  it("parses decimal rainfall text and archives the raw JSON", async () => {
    const dir = await tempDir();
    const raw = JSON.stringify({
      type: "Feature",
      properties: {
        parameter: {
          PRECTOTCORR: {
            "20260301": 1.5,
            "20260302": 0,
            "20260303": 12.34,
          },
        },
      },
      header: { fill_value: -999 },
      parameters: { PRECTOTCORR: { units: "mm/day" } },
    });
    const fetchFn = fetchSequence([response(raw)]);
    const result = await createLiveNasaPowerProvider(dir, { fetchFn }).getSeasonalRainfall(
      QUERY,
    );
    expect(result).toMatchObject({
      source: "nasa-power",
      datasetVersion: NASA_POWER_DATASET_VERSION,
      dailyMmX100: [150, 0, 1234],
      rawSha256: createHash("sha256").update(raw).digest("hex"),
    });
    await expect(readFile(join(dir, result.rawUri), "utf8")).resolves.toBe(raw);
  });

  it("treats fill values as missing days", async () => {
    const dir = await tempDir();
    const raw = JSON.stringify({
      properties: {
        parameter: {
          PRECTOTCORR: {
            "20260301": 1.5,
            "20260302": -999,
            "20260303": 12.34,
          },
        },
      },
      header: { fill_value: -999 },
      parameters: { PRECTOTCORR: { units: "mm/day" } },
    });
    const fetchFn = fetchSequence([response(raw)]);
    await expect(
      createLiveNasaPowerProvider(dir, { fetchFn }).getSeasonalRainfall(QUERY),
    ).rejects.toThrow(/missing day: 2026-03-02/);
  });

  it("keeps snapshot mode as the default factory", async () => {
    const dir = await tempDir();
    await expect(createNasaPowerProvider(dir).getSeasonalRainfall(QUERY)).rejects.toThrow(
      /snapshot file not found/,
    );
  });
});
