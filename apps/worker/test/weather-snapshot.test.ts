import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SeasonalRainfallQuery } from "../src/weather/provider.ts";
import { CHIRPS_DATASET_VERSION, createChirpsProvider } from "../src/weather/chirps.ts";
import { createNasaPowerProvider, NASA_POWER_DATASET_VERSION } from "../src/weather/nasa-power.ts";
import { eachDateInRange, SnapshotError } from "../src/weather/snapshot-file.ts";

const QUERY: SeasonalRainfallQuery = {
  gridCellId: "cell-001",
  startDate: "2026-03-01",
  endDate: "2026-03-03",
  timezone: "Africa/Dar_es_Salaam",
};

let dirs: string[] = [];

afterEach(async () => {
  const { rm } = await import("node:fs/promises");
  for (const dir of dirs) {
    await rm(dir, { recursive: true, force: true });
  }
  dirs = [];
});

async function snapshotDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "shamba-weather-"));
  dirs.push(dir);
  return dir;
}

async function writeSnapshot(
  dir: string,
  source: string,
  body: unknown,
  query: SeasonalRainfallQuery = QUERY,
): Promise<{ raw: string; sha256: string }> {
  const folder = join(dir, source, query.gridCellId);
  await mkdir(folder, { recursive: true });
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  await writeFile(join(folder, `${query.startDate}_${query.endDate}.json`), raw);
  return { raw, sha256: createHash("sha256").update(raw).digest("hex") };
}

function validBody(query: SeasonalRainfallQuery = QUERY): Record<string, unknown> {
  return {
    format: "shambashield-weather-snapshot/1",
    source: "chirps",
    datasetVersion: CHIRPS_DATASET_VERSION,
    gridCellId: query.gridCellId,
    startDate: query.startDate,
    endDate: query.endDate,
    timezone: query.timezone,
    daily: [
      { date: "2026-03-01", mm: "1.5" },
      { date: "2026-03-02", mm: "0" },
      { date: "2026-03-03", mm: "12.34" },
    ],
  };
}

describe("snapshot files", () => {
  it("reads and hashes a valid season", async () => {
    const dir = await snapshotDir();
    const { sha256 } = await writeSnapshot(dir, "chirps", validBody());
    const result = await createChirpsProvider(dir).getSeasonalRainfall(QUERY);
    expect(result).toMatchObject({
      source: "chirps",
      datasetVersion: CHIRPS_DATASET_VERSION,
      expectedDays: 3,
      observedDays: 3,
      rawSha256: sha256,
    });
    expect(result.dailyMmX100).toStrictEqual([150, 0, 1234]);
    expect(result.rawUri).toBe("chirps/cell-001/2026-03-01_2026-03-03.json");
  });

  it("reads the check source with its own dataset tag", async () => {
    const dir = await snapshotDir();
    await writeSnapshot(dir, "nasa-power", {
      ...validBody(),
      source: "nasa-power",
      datasetVersion: NASA_POWER_DATASET_VERSION,
    });
    const result = await createNasaPowerProvider(dir).getSeasonalRainfall(QUERY);
    expect(result.source).toBe("nasa-power");
    expect(result.datasetVersion).toBe(NASA_POWER_DATASET_VERSION);
  });

  it("rejects a missing or unreadable file", async () => {
    const dir = await snapshotDir();
    await expect(createChirpsProvider(dir).getSeasonalRainfall(QUERY)).rejects.toBeInstanceOf(
      SnapshotError,
    );
    await writeSnapshot(dir, "chirps", "{not json");
    await expect(createChirpsProvider(dir).getSeasonalRainfall(QUERY)).rejects.toBeInstanceOf(
      SnapshotError,
    );
  });

  it("rejects envelope mismatches", async () => {
    const dir = await snapshotDir();
    for (const patch of [
      { format: "other/9" },
      { source: "nasa-power" },
      { datasetVersion: "CHIRPS-1.0" },
      { gridCellId: "cell-002" },
      { startDate: "2026-03-02" },
      { timezone: "UTC" },
    ]) {
      await writeSnapshot(dir, "chirps", { ...validBody(), ...patch });
      await expect(createChirpsProvider(dir).getSeasonalRainfall(QUERY)).rejects.toBeInstanceOf(
        SnapshotError,
      );
    }
  });

  it("rejects gaps, duplicates, and out-of-range days", async () => {
    const dir = await snapshotDir();
    const provider = createChirpsProvider(dir);
    await writeSnapshot(dir, "chirps", {
      ...validBody(),
      daily: [
        { date: "2026-03-01", mm: "1" },
        { date: "2026-03-03", mm: "1" },
      ],
    });
    await expect(provider.getSeasonalRainfall(QUERY)).rejects.toThrow(/missing day/);

    await writeSnapshot(dir, "chirps", {
      ...validBody(),
      daily: [
        { date: "2026-03-01", mm: "1" },
        { date: "2026-03-01", mm: "1" },
        { date: "2026-03-02", mm: "1" },
        { date: "2026-03-03", mm: "1" },
      ],
    });
    await expect(provider.getSeasonalRainfall(QUERY)).rejects.toThrow(/duplicate day/);

    await writeSnapshot(dir, "chirps", {
      ...validBody(),
      daily: [
        { date: "2026-03-01", mm: "1" },
        { date: "2026-03-02", mm: "1" },
        { date: "2026-03-03", mm: "1" },
        { date: "2026-03-04", mm: "1" },
      ],
    });
    await expect(provider.getSeasonalRainfall(QUERY)).rejects.toThrow(/outside/);
  });

  it("rejects bad rainfall values without floating point", async () => {
    const dir = await snapshotDir();
    const provider = createChirpsProvider(dir);
    for (const mm of ["12.345", "-1", "1e3", "abc", ""]) {
      await writeSnapshot(dir, "chirps", {
        ...validBody(),
        daily: [
          { date: "2026-03-01", mm },
          { date: "2026-03-02", mm: "0" },
          { date: "2026-03-03", mm: "0" },
        ],
      });
      await expect(provider.getSeasonalRainfall(QUERY)).rejects.toBeInstanceOf(SnapshotError);
    }
  });

  it("rejects bad queries before touching disk", async () => {
    const dir = await snapshotDir();
    const provider = createChirpsProvider(dir);
    for (const patch of [
      { startDate: "2026-03-05" },
      { startDate: "2026-02-30" },
      { startDate: "03/01/2026" },
      { timezone: "Mars/Olympus" },
      { gridCellId: "../escape" },
      { gridCellId: "" },
    ]) {
      await expect(
        provider.getSeasonalRainfall({ ...QUERY, ...patch }),
      ).rejects.toBeInstanceOf(SnapshotError);
    }
    await expect(
      provider.getSeasonalRainfall({ ...QUERY, startDate: "2024-01-01", endDate: "2026-03-03" }),
    ).rejects.toThrow(/exceeds/);
  });
});

describe("eachDateInRange", () => {
  it("walks month and leap-day boundaries", () => {
    expect(eachDateInRange("2024-02-28", "2024-03-01")).toStrictEqual([
      "2024-02-28",
      "2024-02-29",
      "2024-03-01",
    ]);
    expect(eachDateInRange("2026-03-01", "2026-03-01")).toStrictEqual(["2026-03-01"]);
  });
});
