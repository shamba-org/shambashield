import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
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
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleCashoutStore } from "../src/payouts/cashout-store.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

let handle: DbHandle;
let db: Database;

interface Fixture {
  batchId: string;
  claimId: string;
}

async function seedFixture(phoneHash: string): Promise<Fixture> {
  const orgId = randomUUID();
  const farmerId = randomUUID();
  const batchId = randomUUID();
  const enrollmentId = randomUUID();
  const claimId = randomUUID();
  await db.insert(organizations).values({
    id: orgId,
    name: `coop-${orgId.slice(0, 8)}`,
    country: "KE",
    region: "Rift",
    settlementAddress: Keypair.random().publicKey(),
  });
  await db.insert(farmers).values({
    id: farmerId,
    orgId,
    externalRef: `ext-${farmerId.slice(0, 8)}`,
    fullNameEnc: "enc-name",
    phoneEnc: "enc-phone",
    phoneHash,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
  });
  await db.insert(coverBatches).values({
    id: batchId,
    orgId,
    seasonName: "long-rains-2026",
    gridCellId: "cell-001",
    timezone: "Africa/Nairobi",
    seasonStartTs: new Date("2026-03-01T00:00:00Z"),
    seasonEndTs: new Date("2026-05-31T00:00:00Z"),
    evaluationTs: new Date("2026-06-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    payoutAmountStroops: 25_0000000n,
    premiumStroops: 1_0000000n,
    totalLiabilityStroops: 25_0000000n,
    status: "triggered",
  });
  await db.insert(enrollments).values({
    id: enrollmentId,
    batchId,
    farmerId,
    payoutAddress: WALLET,
    leafHash: "77".repeat(32),
    leafIndex: 0,
    merkleProof: [],
  });
  await db.insert(claims).values({
    id: claimId,
    batchId,
    enrollmentId,
    wallet: WALLET,
    amountStroops: 25_0000000n,
    status: "confirmed",
  });
  return { batchId, claimId };
}

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  db = handle.db;
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterAll(async () => {
  await handle.close();
});

describe("drizzle cashout store", () => {
  it("loads the claim with its payout phone hash", async () => {
    const store = drizzleCashoutStore(db);
    const { claimId } = await seedFixture(`ph-${randomUUID()}`);
    const loaded = await store.loadCashoutClaim(claimId);
    expect(loaded).toMatchObject({
      claimId,
      wallet: WALLET,
      amountStroops: 25_0000000n,
      claimStatus: "confirmed",
    });
    expect(loaded?.phoneHash).toMatch(/^ph-/);
    await expect(store.loadCashoutClaim(randomUUID())).resolves.toBeNull();
  });

  it("runs the pending lifecycle and reverses without touching the claim", async () => {
    const store = drizzleCashoutStore(db);
    const { batchId, claimId } = await seedFixture(`ph-${randomUUID()}`);

    await store.saveCashoutPending(claimId, "pilot-anchor");
    await store.saveCashoutPending(claimId, "pilot-anchor");
    await expect(store.loadCashoutByClaim(claimId)).resolves.toMatchObject({
      provider: "pilot-anchor",
      externalId: null,
      status: "pending",
    });

    const pending = await store.loadPendingCashouts(batchId, 10);
    expect(pending.map((row) => row.claimId)).toContain(claimId);

    const externalId = `ext-1-${randomUUID().slice(0, 8)}`;
    await store.saveCashoutResult({ claimId, externalId, status: "pending" });
    await store.updateCashoutStatus({ claimId, externalId, status: "paid" });
    await expect(store.loadCashoutByClaim(claimId)).resolves.toMatchObject({
      externalId,
      status: "paid",
    });
    const afterPaid = await store.loadPendingCashouts(batchId, 10);
    expect(afterPaid.map((row) => row.claimId)).not.toContain(claimId);

    await expect(store.recordCashoutReversal(claimId)).resolves.toBe(true);
    await expect(store.recordCashoutReversal(randomUUID())).resolves.toBe(false);
    await expect(store.loadCashoutByClaim(claimId)).resolves.toMatchObject({
      status: "reversed",
    });
    const claimRows = await db
      .select({ status: claims.status })
      .from(claims)
      .where(eq(claims.id, claimId));
    expect(claimRows[0]?.status).toBe("confirmed");
  });
});
