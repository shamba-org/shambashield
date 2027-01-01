import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  cashoutRequests,
  chainCursor,
  claims,
  coverBatches,
  createDb,
  dailyReconciliations,
  enrollments,
  farmers,
  opsAlerts,
  seedFakeData,
  type DbHandle,
} from "@shambashield/db";
import type { CoverPoolClient, PoolState } from "@shambashield/stellar";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/build-app.ts";
import type { SessionVerifier } from "../src/plugins/auth.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";
let userId = "";

function auth(): { authorization: string } {
  return { authorization: "Bearer ops-token" };
}

function poolState(): PoolState {
  return {
    config: {
      admin: WALLET,
      capitalProvider: WALLET,
      pauseGuardian: WALLET,
      riskChallenger: WALLET,
      usdc: WALLET,
      oracleSigners: [],
      oracleThreshold: 2,
      challengeWindowSecs: 172_800n,
      manualGraceSecs: 604_800n,
      enrollmentPaused: false,
      openProposals: 1,
    },
    reservedLiability: 100_0000000n,
    nextBatchId: 8n,
    poolBalance: 1_000_0000000n,
    usdcFrozen: false,
    freeCapital: 900_0000000n,
  };
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_ops_test_${process.pid}_${randomBytes(4).toString("hex")}`;

  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  adminHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;

  testHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  const seed = await seedFakeData(testUrl.toString());
  orgId = seed.orgId;
  userId = seed.userId;

  const db = testHandle.db;
  const farmerId = randomUUID();
  await db.insert(farmers).values({
    id: farmerId,
    orgId,
    externalRef: "FARM-OPS-1",
    fullNameEnc: "enc",
    phoneEnc: "enc",
    phoneHash: `ph-${randomUUID()}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
    status: "active",
  });
  const batchId = randomUUID();
  await db.insert(coverBatches).values({
    id: batchId,
    orgId,
    onchainBatchId: 7n,
    seasonName: "ops-test",
    gridCellId: "cell-001",
    timezone: "Africa/Nairobi",
    seasonStartTs: new Date("2027-03-01T00:00:00Z"),
    seasonEndTs: new Date("2027-05-31T00:00:00Z"),
    evaluationTs: new Date("2027-06-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    payoutAmountStroops: 25_0000000n,
    premiumStroops: 0n,
    totalLiabilityStroops: 25_0000000n,
    merkleRoot: "33".repeat(32),
    status: "triggered",
  });
  const enrollmentId = randomUUID();
  await db.insert(enrollments).values({
    id: enrollmentId,
    batchId,
    farmerId,
    payoutAddress: WALLET,
    leafHash: "77".repeat(32),
    leafIndex: 0,
    merkleProof: [],
    status: "exception",
  });
  const claimId = randomUUID();
  await db.insert(claims).values({
    id: claimId,
    batchId,
    enrollmentId,
    wallet: WALLET,
    amountStroops: 25_0000000n,
    status: "failed",
    attempts: 5,
    failureCode: "SIMULATION_FAILED",
  });
  await db.insert(cashoutRequests).values({
    id: randomUUID(),
    claimId,
    provider: "pilot-anchor",
    externalId: "ext-ops-1",
    status: "failed",
    failureCode: "ANCHOR_DECLINED",
  });
  await db.insert(chainCursor).values({
    network: "testnet",
    contractId: "CCONTRACT",
    lastLedger: 12345n,
    lastEventCursor: "12345-1",
  });
  await db.insert(dailyReconciliations).values({
    id: randomUUID(),
    date: "2027-06-02",
    chainBalance: 1_000_0000000n,
    chainReserved: 100_0000000n,
    dbPaid: 50_0000000n,
    dbPending: 5_0000000n,
    difference: 0n,
    status: "matched",
  });
  await db.insert(opsAlerts).values({
    id: randomUUID(),
    dedupeKey: "alert-test-ops",
    code: "BATCH_STALLED",
    severity: "warning",
    entityId: batchId,
    message: "batch stalled",
    sentAt: new Date("2027-06-02T12:00:00Z"),
  });

  const verifier: SessionVerifier = {
    verify: async (token: string) =>
      token === "ops-token"
        ? { userId, email: "ops@shambashield.test" }
        : null,
  };
  const poolClient: Pick<CoverPoolClient, "getPoolState"> = {
    getPoolState: async () => poolState(),
  };
  app = buildApp({
    logger: false,
    db,
    network: "testnet",
    chainServers: { poolClient },
    verifier,
    opsAdminEmails: ["ops@shambashield.test"],
  });
  await app.ready();
}, 30_000);

afterAll(async () => {
  await app?.close();
  app = undefined;
  await testHandle?.close();
  testHandle = undefined;
  try {
    if (databaseCreated) {
      await adminHandle?.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    }
  } finally {
    await adminHandle?.close();
    adminHandle = undefined;
  }
});

function requireApp(): FastifyInstance {
  if (app === undefined) {
    throw new Error("The integration test API app is not ready.");
  }
  return app;
}

describe("API ops routes", () => {
  it("reports pool, sync, and queue health", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: "/api/ops/health",
      headers: auth(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      network: "testnet",
      chain: {
        configured: true,
        poolBalance: "10000000000",
        reservedLiability: "1000000000",
        freeCapital: "9000000000",
        usdcFrozen: false,
        nextBatchId: "8",
        openProposals: 1,
        enrollmentPaused: false,
      },
      sync: {
        lastLedger: "12345",
        lastEventCursor: "12345-1",
        updatedAt: expect.any(String),
      },
      queues: {
        pendingClaims: 0,
        failedClaims: 1,
        pendingCashouts: 0,
        openExceptions: 1,
        openBatches: 0,
      },
    });
  });

  it("lists open exceptions without PII", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: "/api/ops/exceptions",
      headers: auth(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      enrollments: Array<{ wallet: string }>;
      claims: Array<{ failureCode: string }>;
      cashouts: Array<{ failureCode: string }>;
    };
    expect(body.enrollments).toHaveLength(1);
    expect(body.enrollments[0]?.wallet).toBe(WALLET);
    expect(body.claims).toHaveLength(1);
    expect(body.claims[0]?.failureCode).toBe("SIMULATION_FAILED");
    expect(body.cashouts).toHaveLength(1);
    expect(body.cashouts[0]?.failureCode).toBe("ANCHOR_DECLINED");
  });

  it("returns reconciliation snapshots with the alert trail", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: "/api/ops/reconciliation",
      headers: auth(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      snapshots: Array<{ date: string; status: string }>;
      alerts: Array<{ code: string; severity: string }>;
    };
    expect(body.snapshots).toStrictEqual([
      expect.objectContaining({ date: "2027-06-02", status: "matched" }),
    ]);
    expect(body.alerts).toStrictEqual([
      expect.objectContaining({ code: "BATCH_STALLED", severity: "warning" }),
    ]);
  });

  it("rejects bad limits and non-ops callers", async () => {
    const server = requireApp();

    const badLimit = await server.inject({
      method: "GET",
      url: "/api/ops/exceptions?limit=500",
      headers: auth(),
    });
    expect(badLimit.statusCode).toBe(400);
    expect(badLimit.json()).toMatchObject({ error: { code: "INVALID_LIMIT" } });

    const anon = await server.inject({ method: "GET", url: "/api/ops/health" });
    expect(anon.statusCode).toBe(401);
  });
});
