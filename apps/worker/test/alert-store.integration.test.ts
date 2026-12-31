import { fileURLToPath } from "node:url";
import {
  coverBatches,
  createDb,
  enrollments,
  type Database,
  type DbHandle,
} from "@shambashield/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleAlertStore } from "../src/chain/alert-store.ts";
import { seedClaimFixture } from "./db-fixtures.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let handle: DbHandle;
let db: Database;

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  db = handle.db;
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterAll(async () => {
  await handle.close();
});

describe("drizzle alert store", () => {
  it("finds stalled batches and open exceptions", async () => {
    const store = drizzleAlertStore(db);
    const { batchId, enrollmentId } = await seedClaimFixture(db);
    await db
      .update(coverBatches)
      .set({
        status: "active",
        seasonStartTs: new Date("2019-01-01T00:00:00Z"),
        seasonEndTs: new Date("2020-01-01T00:00:00Z"),
        evaluationTs: new Date("2020-02-01T00:00:00Z"),
      })
      .where(eq(coverBatches.id, batchId));
    await db
      .update(enrollments)
      .set({ status: "exception" })
      .where(eq(enrollments.id, enrollmentId));

    const stalled = await store.loadStalledBatches(new Date("2021-01-01T00:00:00Z"), 10);
    expect(stalled.map((row) => row.id)).toContain(batchId);
    const fresh = await store.loadStalledBatches(new Date("2019-01-01T00:00:00Z"), 10);
    expect(fresh.map((row) => row.id)).not.toContain(batchId);

    const exceptions = await store.loadOpenExceptions(10);
    expect(exceptions.map((row) => row.enrollmentId)).toContain(enrollmentId);
  });

  it("round-trips dedupe rows", async () => {
    const store = drizzleAlertStore(db);
    const dedupeKey = `alert-test-${Date.now()}`;
    await expect(store.loadAlert(dedupeKey)).resolves.toBeNull();
    await store.saveAlert({
      dedupeKey,
      code: "BATCH_STALLED",
      severity: "warning",
      entityId: "batch-1",
      message: "batch batch-1 stalled in active.",
      sentAt: new Date("2026-06-02T12:00:00Z"),
    });
    await expect(store.loadAlert(dedupeKey)).resolves.toMatchObject({
      code: "BATCH_STALLED",
      severity: "warning",
    });
    await store.saveAlert({
      dedupeKey,
      code: "BATCH_STALLED",
      severity: "warning",
      entityId: "batch-1",
      message: "batch batch-1 stalled in active.",
      sentAt: new Date("2026-06-03T12:00:00Z"),
    });
    const reloaded = await store.loadAlert(dedupeKey);
    expect(reloaded?.sentAt.toISOString()).toBe("2026-06-03T12:00:00.000Z");
  });
});
