import { fileURLToPath } from "node:url";
import {
  claims,
  coverBatches,
  createDb,
  enrollments,
  farmers,
  organizations,
  type Database,
  type DbHandle,
} from "@shambashield/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { drizzleClaimKeeperStore } from "../src/payouts/store.ts";
import { FIXTURE_WALLET, seedClaimFixture, type ClaimFixture } from "./db-fixtures.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let handle: DbHandle;
let db: Database;
const seeded: ClaimFixture[] = [];

async function seedTestFixture(
  claimStatus: "submitted" | "confirmed",
): Promise<ClaimFixture> {
  const fixture = await seedClaimFixture(db, { claimStatus });
  seeded.push(fixture);
  return fixture;
}

async function cleanupFixtures(): Promise<void> {
  for (const fixture of seeded.splice(0)) {
    await db.delete(claims).where(eq(claims.batchId, fixture.batchId));
    await db.delete(enrollments).where(eq(enrollments.batchId, fixture.batchId));
    await db.delete(coverBatches).where(eq(coverBatches.id, fixture.batchId));
    await db.delete(farmers).where(eq(farmers.orgId, fixture.orgId));
    await db.delete(organizations).where(eq(organizations.id, fixture.orgId));
  }
}

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  db = handle.db;
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterEach(cleanupFixtures);

afterAll(async () => {
  await cleanupFixtures();
  await handle.close();
});

describe("drizzle claim keeper store", () => {
  it("keeps a confirmed claim and paid enrollment when a late keeper fails", async () => {
    const store = drizzleClaimKeeperStore(db);
    const fixture = await seedTestFixture("confirmed");
    const confirmedTx = "aa".repeat(32);
    const lateTx = "bb".repeat(32);
    await db
      .update(claims)
      .set({
        txHash: confirmedTx,
        attempts: 1,
        paidAt: new Date("2026-06-01T00:00:00Z"),
      })
      .where(eq(claims.id, fixture.claimId));
    await db
      .update(enrollments)
      .set({ status: "paid" })
      .where(eq(enrollments.id, fixture.enrollmentId));

    const attempts = await store.recordClaimFailure({
      batchId: fixture.batchId,
      enrollmentId: fixture.enrollmentId,
      wallet: FIXTURE_WALLET,
      amountStroops: 25_0000000n,
      failureCode: "SubmitError",
    });
    await store.saveClaimSubmitted({
      batchId: fixture.batchId,
      enrollmentId: fixture.enrollmentId,
      wallet: FIXTURE_WALLET,
      amountStroops: 25_0000000n,
      txHash: lateTx,
    });
    await store.markEnrollmentException(fixture.enrollmentId);

    const claimRows = await db
      .select()
      .from(claims)
      .where(eq(claims.id, fixture.claimId));
    const enrollmentRows = await db
      .select({ status: enrollments.status })
      .from(enrollments)
      .where(eq(enrollments.id, fixture.enrollmentId));

    expect(attempts).toBe(0);
    expect(claimRows[0]).toMatchObject({
      status: "confirmed",
      txHash: confirmedTx,
      failureCode: null,
      attempts: 1,
    });
    expect(enrollmentRows[0]?.status).toBe("paid");
  });

  it("still records a failure and can mark an enrolled row as an exception", async () => {
    const store = drizzleClaimKeeperStore(db);
    const fixture = await seedTestFixture("submitted");
    await db
      .update(claims)
      .set({ attempts: 4 })
      .where(eq(claims.id, fixture.claimId));

    const attempts = await store.recordClaimFailure({
      batchId: fixture.batchId,
      enrollmentId: fixture.enrollmentId,
      wallet: FIXTURE_WALLET,
      amountStroops: 25_0000000n,
      failureCode: "SubmitError",
    });
    await store.markEnrollmentException(fixture.enrollmentId);

    const claimRows = await db
      .select()
      .from(claims)
      .where(eq(claims.id, fixture.claimId));
    const enrollmentRows = await db
      .select({ status: enrollments.status })
      .from(enrollments)
      .where(eq(enrollments.id, fixture.enrollmentId));

    expect(attempts).toBe(5);
    expect(claimRows[0]).toMatchObject({
      status: "failed",
      failureCode: "SubmitError",
      attempts: 5,
    });
    expect(enrollmentRows[0]?.status).toBe("exception");
  });
});
