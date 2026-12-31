import { fileURLToPath } from "node:url";
import { createDb, type Database, type DbHandle } from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleReconcileStore } from "../src/chain/reconcile-store.ts";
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

describe("drizzle reconcile store", () => {
  it("sums confirmed and open claims as bigints", async () => {
    const store = drizzleReconcileStore(db);
    const before = await store.loadClaimTotals();
    expect(typeof before.paid).toBe("bigint");
    expect(typeof before.pending).toBe("bigint");

    await seedClaimFixture(db, { claimStatus: "confirmed", amountStroops: 10_0000000n });
    await seedClaimFixture(db, { claimStatus: "submitted", amountStroops: 3_0000000n });
    await seedClaimFixture(db, { claimStatus: "pending", amountStroops: 2_0000000n });
    await seedClaimFixture(db, { claimStatus: "failed", amountStroops: 99_0000000n });

    const after = await store.loadClaimTotals();
    // Other integration files insert claims concurrently, so totals
    // only move upward; the seeded rows must at least be included.
    expect(after.paid - before.paid >= 10_0000000n).toBe(true);
    expect(after.pending - before.pending >= 5_0000000n).toBe(true);
  });

  it("upserts the daily snapshot and reads the latest", async () => {
    const store = drizzleReconcileStore(db);
    await store.saveSnapshot({
      date: "2026-06-02",
      chainBalance: 1_000_0000000n,
      chainReserved: 100_0000000n,
      dbPaid: 50_0000000n,
      dbPending: 5_0000000n,
      difference: 0n,
      status: "matched",
    });
    await store.saveSnapshot({
      date: "2026-06-02",
      chainBalance: 1_000_0000000n,
      chainReserved: 100_0000000n,
      dbPaid: 55_0000000n,
      dbPending: 0n,
      difference: 5_0000000n,
      status: "difference",
    });
    const latest = await store.loadLatestSnapshot();
    expect(latest).toMatchObject({ date: "2026-06-02", status: "difference" });
    expect(latest?.difference).toBe(5_0000000n);
  });
});
