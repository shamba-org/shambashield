import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { coverBatches, createDb, organizations, type DbHandle } from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleWeatherStore, type ObservationRow } from "../src/weather/store.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let handle: DbHandle;
let batchId: string;

function observation(batch: string, role: "primary" | "check"): ObservationRow {
  return {
    batchId: batch,
    role,
    source: role === "primary" ? "chirps" : "nasa-power",
    gridCellId: "cell-001",
    seasonStart: new Date("2026-03-01T00:00:00Z"),
    seasonEnd: new Date("2026-03-03T00:00:00Z"),
    rainfallMmX100: 300,
    expectedDays: 3,
    observedDays: 3,
    rawUri: `${role}/cell-001.json`,
    rawSha256: role === "primary" ? "1".repeat(64) : "2".repeat(64),
    datasetVersion: "test",
    computedAt: new Date("2026-04-01T00:00:00Z"),
  };
}

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  const orgId = randomUUID();
  batchId = randomUUID();
  await handle.db.insert(organizations).values({
    id: orgId,
    name: "Weather Store Test Coop",
    country: "Testland",
    region: "Test Region",
    settlementAddress: `TEST-${orgId}`,
  });
  await handle.db.insert(coverBatches).values({
    id: batchId,
    orgId,
    seasonName: "2026 Long Rains",
    gridCellId: "cell-001",
    timezone: "Africa/Dar_es_Salaam",
    seasonStartTs: new Date("2026-03-01T00:00:00+03:00"),
    seasonEndTs: new Date("2026-03-03T23:59:59+03:00"),
    evaluationTs: new Date("2026-04-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    payoutAmountStroops: 25_0000000n,
    premiumStroops: 0n,
    totalLiabilityStroops: 2_500_0000000n,
    status: "active",
  });
}, 30_000);

afterAll(async () => {
  await handle.close();
});

describe("drizzleWeatherStore", () => {
  it("loads a batch for weather evaluation", async () => {
    const store = drizzleWeatherStore(handle.db);
    const batch = await store.loadBatchForWeather(batchId);
    expect(batch).toMatchObject({
      id: batchId,
      gridCellId: "cell-001",
      timezone: "Africa/Dar_es_Salaam",
      thresholdMmX100: 20_000,
      status: "active",
    });
    await expect(store.loadBatchForWeather(randomUUID())).resolves.toBeNull();
  });

  it("saves and loads observations", async () => {
    const store = drizzleWeatherStore(handle.db);
    await store.saveObservations([]);
    await store.saveObservations([observation(batchId, "primary"), observation(batchId, "check")]);
    const rows = await store.loadObservations(batchId);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.role === "primary")).toMatchObject({
      source: "chirps",
      rainfallMmX100: 300,
    });
    await expect(store.loadObservations(randomUUID())).resolves.toStrictEqual([]);
  });

  it("fails loudly on a conflicting insert", async () => {
    const store = drizzleWeatherStore(handle.db);
    await expect(store.saveObservations([observation(batchId, "primary")])).rejects.toThrow();
  });
});
