import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  cashoutRequests,
  claims,
  coverBatches,
  createDb,
  enrollments,
  farmers,
  oracleProposals,
  organizations,
  weatherObservations,
  type DbHandle,
} from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleJobCandidates } from "../src/job-candidates.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const ORG_ID = "00000000-0000-4000-8000-000000000001";

type BatchStatus = NonNullable<typeof coverBatches.$inferInsert.status>;
type CashoutStatus = NonNullable<typeof cashoutRequests.$inferInsert.status>;
type ClaimStatus = NonNullable<typeof claims.$inferInsert.status>;

let adminHandle: DbHandle;
let testHandle: DbHandle;
let databaseName = "";
const leafIndexByBatch = new Map<string, number>();

const now = new Date("2027-01-15T00:00:00.000Z");
const ids = {
  weatherDueOld: randomUUID(),
  weatherDuePartial: randomUUID(),
  weatherFuture: randomUUID(),
  weatherDone: randomUUID(),
  weatherDraft: randomUUID(),
  proposalReady: randomUUID(),
  proposalNullTx: randomUUID(),
  proposalSubmitted: randomUUID(),
  proposalNoOnchain: randomUUID(),
  proposalMissingCheck: randomUUID(),
  finalizeProposed: randomUUID(),
  finalizeDisputed: randomUUID(),
  finalizeOffchain: randomUUID(),
  finalizeTriggered: randomUUID(),
  triggeredOnchain: randomUUID(),
  triggeredOffchain: randomUUID(),
  cashoutBatchA: randomUUID(),
  cashoutBatchB: randomUUID(),
  noCashoutClaim: randomUUID(),
  failedCashoutClaim: randomUUID(),
  pendingNoExternalClaim: randomUUID(),
  pendingWithExternalClaim: randomUUID(),
  paidCashoutClaim: randomUUID(),
  reversedCashoutClaim: randomUUID(),
  unconfirmedClaim: randomUUID(),
  batchBPendingNoExternalClaim: randomUUID(),
  batchBPendingWithExternalClaim: randomUUID(),
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function insertBatch(
  id: string,
  status: BatchStatus,
  evaluationTs: Date,
  onchainBatchId: bigint | null = null,
): Promise<void> {
  await testHandle.db.insert(coverBatches).values({
    id,
    orgId: ORG_ID,
    onchainBatchId,
    seasonName: `season-${id.slice(0, 8)}`,
    gridCellId: "chirps-0.05:1830:4344",
    timezone: "Africa/Nairobi",
    seasonStartTs: new Date(evaluationTs.getTime() - 100 * DAY_MS),
    seasonEndTs: new Date(evaluationTs.getTime() - 10 * DAY_MS),
    evaluationTs,
    thresholdMmX100: 8000,
    payoutAmountStroops: 100_000_000n,
    premiumStroops: 0n,
    totalLiabilityStroops: 100_000_000n,
    status,
  });
}

async function insertWeatherObservation(
  batchId: string,
  role: "primary" | "check",
): Promise<void> {
  await testHandle.db.insert(weatherObservations).values({
    id: randomUUID(),
    batchId,
    role,
    source: role === "primary" ? "chirps" : "nasa-power",
    gridCellId: "chirps-0.05:1830:4344",
    seasonStart: new Date(now.getTime() - 100 * DAY_MS),
    seasonEnd: new Date(now.getTime() - 10 * DAY_MS),
    rainfallMmX100: 9000,
    expectedDays: 90,
    observedDays: 90,
    rawUri: `file:///tmp/${batchId}-${role}.json`,
    rawSha256: "ab".repeat(32),
    datasetVersion: "test-1",
    computedAt: now,
  });
}

async function insertProposal(batchId: string, txHash: string | null): Promise<void> {
  await testHandle.db.insert(oracleProposals).values({
    id: randomUUID(),
    batchId,
    rainfallMmX100: 9000,
    dataHash: "cd".repeat(32),
    observedAt: now,
    signatures: [],
    txHash,
  });
}

async function insertClaim(
  batchId: string,
  claimId: string,
  status: ClaimStatus,
  updatedAt: Date,
  cashout?: { status: CashoutStatus; externalId?: string | null },
): Promise<void> {
  const farmerId = randomUUID();
  const enrollmentId = randomUUID();
  const leafIndex = leafIndexByBatch.get(batchId) ?? 0;
  leafIndexByBatch.set(batchId, leafIndex + 1);
  await testHandle.db.insert(farmers).values({
    id: farmerId,
    orgId: ORG_ID,
    externalRef: `ext-${farmerId.slice(0, 8)}`,
    fullNameEnc: "enc-name",
    phoneEnc: "enc-phone",
    phoneHash: `ph-${farmerId.slice(0, 8)}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "chirps-0.05:1830:4344",
  });
  await testHandle.db.insert(enrollments).values({
    id: enrollmentId,
    batchId,
    farmerId,
    payoutAddress: `G${farmerId.replaceAll("-", "").toUpperCase()}A`,
    leafHash: "77".repeat(32),
    leafIndex,
    merkleProof: [],
  });
  await testHandle.db.insert(claims).values({
    id: claimId,
    batchId,
    enrollmentId,
    wallet: `G${farmerId.replaceAll("-", "").toUpperCase()}A`,
    amountStroops: 100_000_000n,
    status,
    updatedAt,
  });
  if (cashout !== undefined) {
    await testHandle.db.insert(cashoutRequests).values({
      id: randomUUID(),
      claimId,
      provider: "test-anchor",
      externalId: cashout.externalId ?? null,
      status: cashout.status,
    });
  }
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ??
      process.env["DATABASE_URL"] ??
      DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the job candidates test on a non-local Postgres host.");
  }
  databaseName = `shambashield_job_candidates_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  adminHandle = createDb(adminUrl.toString());
  try {
    await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  } catch (error) {
    await adminHandle.close();
    throw new Error(
      `Could not create the temporary Postgres database. Start local Postgres first or set TEST_DATABASE_URL. ${errorMessage(error)}`,
    );
  }
  testHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  await testHandle.db.insert(organizations).values({
    id: ORG_ID,
    name: "Candidate Test Cooperative",
    country: "KE",
    region: "Coast",
    settlementAddress: "GCANDIDATETESTSETTLEMENTADDRESSAAAAAAAAAAAAAAAAAAAAAAAAA",
    status: "active",
  });

  // Weather sweep fixtures.
  await insertBatch(ids.weatherDueOld, "active", new Date(now.getTime() - 10 * DAY_MS));
  await insertBatch(ids.weatherDuePartial, "active", new Date(now.getTime() - 9 * DAY_MS));
  await insertWeatherObservation(ids.weatherDuePartial, "primary");
  await insertBatch(ids.weatherFuture, "active", new Date(now.getTime() + DAY_MS));
  await insertBatch(ids.weatherDone, "active", new Date(now.getTime() - 3 * DAY_MS));
  await insertWeatherObservation(ids.weatherDone, "primary");
  await insertWeatherObservation(ids.weatherDone, "check");
  await insertBatch(ids.weatherDraft, "draft", new Date(now.getTime() - 4 * DAY_MS));

  // Proposal sweep fixtures.
  await insertBatch(ids.proposalReady, "active", new Date(now.getTime() - 5 * DAY_MS), 101n);
  await insertWeatherObservation(ids.proposalReady, "primary");
  await insertWeatherObservation(ids.proposalReady, "check");

  await insertBatch(ids.proposalNullTx, "active", new Date(now.getTime() - 4 * DAY_MS), 102n);
  await insertWeatherObservation(ids.proposalNullTx, "primary");
  await insertWeatherObservation(ids.proposalNullTx, "check");
  await insertProposal(ids.proposalNullTx, null);

  await insertBatch(ids.proposalSubmitted, "active", new Date(now.getTime() - 6 * DAY_MS), 103n);
  await insertWeatherObservation(ids.proposalSubmitted, "primary");
  await insertWeatherObservation(ids.proposalSubmitted, "check");
  await insertProposal(ids.proposalSubmitted, "tx-submitted");

  await insertBatch(ids.proposalNoOnchain, "active", new Date(now.getTime() - 7 * DAY_MS));
  await insertWeatherObservation(ids.proposalNoOnchain, "primary");
  await insertWeatherObservation(ids.proposalNoOnchain, "check");

  await insertBatch(ids.proposalMissingCheck, "active", new Date(now.getTime() - 8 * DAY_MS), 104n);
  await insertWeatherObservation(ids.proposalMissingCheck, "primary");

  // Finalize sweep fixtures.
  await insertBatch(ids.finalizeProposed, "trigger_proposed", new Date(now.getTime() - 9 * DAY_MS), 201n);
  await insertBatch(ids.finalizeDisputed, "disputed", new Date(now.getTime() - 10 * DAY_MS), 202n);
  await insertBatch(ids.finalizeOffchain, "trigger_proposed", new Date(now.getTime() - 11 * DAY_MS));
  await insertBatch(ids.finalizeTriggered, "triggered", new Date(now.getTime() - 12 * DAY_MS), 203n);
  await insertBatch(ids.triggeredOnchain, "triggered", new Date(now.getTime() - 13 * DAY_MS), 204n);
  await insertBatch(ids.triggeredOffchain, "triggered", new Date(now.getTime() - 14 * DAY_MS));

  // Cash-out sweep fixtures. Use expired batches with no on-chain id so they do not enter batch sweeps.
  await insertBatch(ids.cashoutBatchA, "expired", new Date(now.getTime() - 20 * DAY_MS));
  await insertBatch(ids.cashoutBatchB, "expired", new Date(now.getTime() - 21 * DAY_MS));

  await insertClaim(ids.cashoutBatchA, ids.noCashoutClaim, "confirmed", new Date(now.getTime() - 5 * HOUR_MS));
  await insertClaim(ids.cashoutBatchA, ids.failedCashoutClaim, "confirmed", new Date(now.getTime() - 4 * HOUR_MS), {
    status: "failed",
  });
  await insertClaim(ids.cashoutBatchA, ids.pendingNoExternalClaim, "confirmed", new Date(now.getTime() - 3 * HOUR_MS), {
    status: "pending",
  });
  await insertClaim(ids.cashoutBatchA, ids.pendingWithExternalClaim, "confirmed", new Date(now.getTime() - 2 * HOUR_MS), {
    status: "pending",
    externalId: "ext-1",
  });
  await insertClaim(ids.cashoutBatchA, ids.paidCashoutClaim, "confirmed", new Date(now.getTime() - HOUR_MS), {
    status: "paid",
  });
  await insertClaim(ids.cashoutBatchA, ids.reversedCashoutClaim, "confirmed", new Date(now.getTime() - 30 * 60 * 1000), {
    status: "reversed",
  });
  await insertClaim(ids.cashoutBatchA, ids.unconfirmedClaim, "pending", new Date(now.getTime() - 6 * HOUR_MS));

  await insertClaim(ids.cashoutBatchB, ids.batchBPendingNoExternalClaim, "confirmed", new Date(now.getTime() - 2.5 * HOUR_MS), {
    status: "pending",
  });
  await insertClaim(ids.cashoutBatchB, ids.batchBPendingWithExternalClaim, "confirmed", new Date(now.getTime() - 1.5 * HOUR_MS), {
    status: "pending",
    externalId: "ext-2",
  });
}, 30_000);

afterAll(async () => {
  if (testHandle !== undefined) {
    await testHandle.close();
  }
  if (adminHandle !== undefined) {
    try {
      if (databaseName !== "") {
        await adminHandle.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      }
    } finally {
      await adminHandle.close();
    }
  }
});

describe("drizzle job candidates", () => {
  const candidates = () => drizzleJobCandidates(testHandle.db);

  it("finds active due weather batches with fewer than two observation roles", async () => {
    await expect(candidates().dueWeatherBatches(now, 25)).resolves.toStrictEqual([
      ids.weatherDueOld,
      ids.weatherDuePartial,
      ids.proposalMissingCheck,
    ]);
    await expect(candidates().dueWeatherBatches(now, 1)).resolves.toStrictEqual([
      ids.weatherDueOld,
    ]);
  });

  it("finds active on-chain proposal candidates with both observations and no submitted tx", async () => {
    await expect(candidates().proposalBatches(now, 25)).resolves.toStrictEqual([
      ids.proposalReady,
      ids.proposalNullTx,
    ]);
    await expect(candidates().proposalBatches(now, 1)).resolves.toStrictEqual([
      ids.proposalReady,
    ]);
  });

  it("finds proposed and disputed on-chain batches for finalize", async () => {
    await expect(candidates().finalizeBatches(25)).resolves.toStrictEqual([
      ids.finalizeDisputed,
      ids.finalizeProposed,
    ]);
    await expect(candidates().finalizeBatches(1)).resolves.toStrictEqual([
      ids.finalizeDisputed,
    ]);
  });

  it("finds on-chain triggered batches", async () => {
    await expect(candidates().triggeredBatches(25)).resolves.toStrictEqual([
      ids.triggeredOnchain,
      ids.finalizeTriggered,
    ]);
  });

  it("finds confirmed claims with no cash-out or a retryable cash-out", async () => {
    await expect(candidates().cashoutClaimIds(25)).resolves.toStrictEqual([
      ids.noCashoutClaim,
      ids.failedCashoutClaim,
      ids.pendingNoExternalClaim,
      ids.batchBPendingNoExternalClaim,
    ]);
    await expect(candidates().cashoutClaimIds(2)).resolves.toStrictEqual([
      ids.noCashoutClaim,
      ids.failedCashoutClaim,
    ]);
  });

  it("finds distinct batches with pending cash-outs", async () => {
    const result = await candidates().pendingCashoutBatchIds(25);
    expect([...result].sort()).toStrictEqual(
      [ids.cashoutBatchA, ids.cashoutBatchB].sort(),
    );
    expect(result).toHaveLength(2);
  });
});
