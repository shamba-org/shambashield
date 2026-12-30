import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runWeatherEvaluate, weatherEvaluateKey } from "../src/jobs/weather-evaluate.ts";
import { CHIRPS_DATASET_VERSION, createChirpsProvider } from "../src/weather/chirps.ts";
import { createNasaPowerProvider, NASA_POWER_DATASET_VERSION } from "../src/weather/nasa-power.ts";
import type { SeasonalRainfallResult } from "../src/weather/provider.ts";
import type { BatchWeatherInput, ObservationRow, WeatherStore } from "../src/weather/store.ts";

const FAST_RETRY = { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 2 };
const TIMEZONE = "Africa/Dar_es_Salaam";
const NOW = () => new Date("2026-05-01T00:00:00Z");

let dirs: string[] = [];

afterEach(async () => {
  for (const dir of dirs) {
    await rm(dir, { recursive: true, force: true });
  }
  dirs = [];
});

function batchFixture(overrides: Partial<BatchWeatherInput> = {}): BatchWeatherInput {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    onchainBatchId: null,
    gridCellId: "cell-001",
    timezone: TIMEZONE,
    seasonStart: new Date("2026-03-01T00:00:00+03:00"),
    seasonEnd: new Date("2026-03-03T23:59:59+03:00"),
    evaluationTs: new Date("2026-04-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    status: "active",
    ...overrides,
  };
}

function fakeStore(batch: BatchWeatherInput | null): WeatherStore & { rows: ObservationRow[] } {
  const rows: ObservationRow[] = [];
  return {
    rows,
    loadBatchForWeather: async () => batch,
    loadObservations: async () => [...rows],
    saveObservations: async (fresh: readonly ObservationRow[]) => {
      rows.push(...fresh);
    },
  };
}

async function writeSeason(
  dir: string,
  source: string,
  datasetVersion: string,
  daily: Array<[string, string]>,
): Promise<void> {
  const folder = join(dir, source, "cell-001");
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, "2026-03-01_2026-03-03.json"),
    JSON.stringify({
      format: "shambashield-weather-snapshot/1",
      source,
      datasetVersion,
      gridCellId: "cell-001",
      startDate: "2026-03-01",
      endDate: "2026-03-03",
      timezone: TIMEZONE,
      daily: daily.map(([date, mm]) => ({ date, mm })),
    }),
  );
}

async function seasonDir(
  primary: Array<[string, string]>,
  check: Array<[string, string]>,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "shamba-eval-"));
  dirs.push(dir);
  await writeSeason(dir, "chirps", CHIRPS_DATASET_VERSION, primary);
  await writeSeason(dir, "nasa-power", NASA_POWER_DATASET_VERSION, check);
  return dir;
}

const LOW: Array<[string, string]> = [
  ["2026-03-01", "1"],
  ["2026-03-02", "1"],
  ["2026-03-03", "1"],
];
const HIGH: Array<[string, string]> = [
  ["2026-03-01", "100"],
  ["2026-03-02", "100"],
  ["2026-03-03", "100"],
];

describe("runWeatherEvaluate", () => {
  it("stores agreeing trigger outcomes without escalation", async () => {
    const dir = await seasonDir(LOW, LOW);
    const store = fakeStore(batchFixture());
    const result = await runWeatherEvaluate(batchFixture().id, {
      store,
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    });
    expect(result).toMatchObject({
      primaryTotalMmX100: 300,
      checkTotalMmX100: 300,
      primaryTriggered: true,
      checkTriggered: true,
      outcomesAgree: true,
      escalated: false,
      escalationReason: null,
      storedRoles: ["primary", "check"],
    });
    expect(store.rows).toHaveLength(2);
    expect(store.rows[0]).toMatchObject({
      role: "primary",
      source: "chirps",
      rainfallMmX100: 300,
      expectedDays: 3,
      observedDays: 3,
    });
  });

  it("stores agreeing no-trigger outcomes without escalation", async () => {
    const dir = await seasonDir(HIGH, HIGH);
    const store = fakeStore(batchFixture());
    const result = await runWeatherEvaluate(batchFixture().id, {
      store,
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    });
    expect(result).toMatchObject({
      primaryTriggered: false,
      checkTriggered: false,
      outcomesAgree: true,
      escalated: false,
    });
  });

  it("escalates when sources disagree on the outcome", async () => {
    const dir = await seasonDir(LOW, HIGH);
    const store = fakeStore(batchFixture());
    const result = await runWeatherEvaluate(batchFixture().id, {
      store,
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    });
    expect(result).toMatchObject({
      primaryTriggered: true,
      checkTriggered: false,
      outcomesAgree: false,
      escalated: true,
      escalationReason: "disagreement",
    });
    expect(store.rows).toHaveLength(2);
  });

  it("skips already-stored snapshots on rerun", async () => {
    const dir = await seasonDir(LOW, LOW);
    const store = fakeStore(batchFixture());
    const deps = {
      store,
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    };
    const first = await runWeatherEvaluate(batchFixture().id, deps);
    const second = await runWeatherEvaluate(batchFixture().id, deps);
    expect(first.storedRoles).toStrictEqual(["primary", "check"]);
    expect(second.storedRoles).toStrictEqual([]);
    expect(second.escalated).toBe(false);
    expect(store.rows).toHaveLength(2);
  });

  it("escalates a revised snapshot without overwriting", async () => {
    const dir = await seasonDir(LOW, LOW);
    const store = fakeStore(batchFixture());
    store.rows.push({
      batchId: batchFixture().id,
      role: "primary",
      source: "chirps",
      gridCellId: "cell-001",
      seasonStart: new Date("2026-03-01T00:00:00Z"),
      seasonEnd: new Date("2026-03-03T00:00:00Z"),
      rainfallMmX100: 999,
      expectedDays: 3,
      observedDays: 3,
      rawUri: "chirps/cell-001/2026-03-01_2026-03-03.json",
      rawSha256: "0".repeat(64),
      datasetVersion: CHIRPS_DATASET_VERSION,
      computedAt: new Date("2026-04-02T00:00:00Z"),
    });
    const result = await runWeatherEvaluate(batchFixture().id, {
      store,
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    });
    expect(result).toMatchObject({ escalated: true, escalationReason: "revision" });
    expect(result.storedRoles).toStrictEqual([]);
    expect(store.rows).toHaveLength(1);
  });

  it("escalates incomplete coverage but stores the evidence", async () => {
    const partial = (source: string): SeasonalRainfallResult => ({
      source,
      datasetVersion: "x",
      dailyMmX100: [100, 100],
      expectedDays: 3,
      observedDays: 2,
      rawUri: `${source}/partial.json`,
      rawSha256: "1".repeat(64),
      computedAt: new Date("2026-04-02T00:00:00Z").toISOString(),
    });
    const store = fakeStore(batchFixture());
    const result = await runWeatherEvaluate(batchFixture().id, {
      store,
      primary: { source: "chirps", getSeasonalRainfall: async () => partial("chirps") },
      check: { source: "nasa-power", getSeasonalRainfall: async () => partial("nasa-power") },
      retry: FAST_RETRY,
      now: NOW,
    });
    expect(result).toMatchObject({ escalated: true, escalationReason: "coverage" });
    expect(store.rows).toHaveLength(2);
    expect(store.rows[0]).toMatchObject({ observedDays: 2, expectedDays: 3 });
  });

  it("rejects missing, inactive, and early batches", async () => {
    const dir = await seasonDir(LOW, LOW);
    const deps = (batch: BatchWeatherInput | null) => ({
      store: fakeStore(batch),
      primary: createChirpsProvider(dir),
      check: createNasaPowerProvider(dir),
      retry: FAST_RETRY,
      now: NOW,
    });
    await expect(
      runWeatherEvaluate("missing", deps(null)),
    ).rejects.toMatchObject({ name: "WeatherEvaluateError", code: "BATCH_NOT_FOUND" });
    const draft = batchFixture({ status: "draft" });
    await expect(runWeatherEvaluate(draft.id, deps(draft))).rejects.toMatchObject({
      code: "BATCH_NOT_ACTIVE",
    });
    const early = batchFixture();
    await expect(
      runWeatherEvaluate(early.id, {
        ...deps(early),
        now: () => new Date("2026-01-01T00:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "TOO_EARLY" });
  });

  it("wraps provider failures after retries", async () => {
    const dir = await mkdtemp(join(tmpdir(), "shamba-eval-empty-"));
    dirs.push(dir);
    const batch = batchFixture();
    await expect(
      runWeatherEvaluate(batch.id, {
        store: fakeStore(batch),
        primary: createChirpsProvider(dir),
        check: createNasaPowerProvider(dir),
        retry: FAST_RETRY,
        now: NOW,
      }),
    ).rejects.toMatchObject({ name: "WeatherEvaluateError", code: "PROVIDER_FAILED" });
  });

  it("builds stable idempotency keys", () => {
    expect(weatherEvaluateKey("batch-1", "2026-04-01")).toBe("weather:batch-1:2026-04-01");
  });
});
