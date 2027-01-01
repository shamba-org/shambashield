import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  batchResolutions,
  claims,
  coverBatches,
  createDb,
  enrollments,
  farmers,
  oracleProposals,
  seedFakeData,
  type DbHandle,
} from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/build-app.ts";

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

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_public_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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

  const db = testHandle.db;
  const farmerId = randomUUID();
  await db.insert(farmers).values({
    id: farmerId,
    orgId: seed.orgId,
    externalRef: "FARM-PUB-1",
    fullNameEnc: "enc-name",
    phoneEnc: "enc-phone",
    phoneHash: `ph-${randomUUID()}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
    status: "active",
  });
  const batchId = randomUUID();
  await db.insert(coverBatches).values({
    id: batchId,
    orgId: seed.orgId,
    onchainBatchId: 7n,
    seasonName: "public-test",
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
    status: "paid",
  });
  await db.insert(claims).values({
    id: randomUUID(),
    batchId,
    enrollmentId,
    wallet: WALLET,
    amountStroops: 25_0000000n,
    status: "confirmed",
    attempts: 1,
  });
  await db.insert(oracleProposals).values({
    id: randomUUID(),
    batchId,
    rainfallMmX100: 4600,
    dataHash: "44".repeat(32),
    observedAt: new Date("2027-06-02T00:00:00Z"),
    signatures: ["aa:bb"],
    txHash: "55".repeat(32),
    status: "finalized",
  });
  await db.insert(batchResolutions).values({
    id: randomUUID(),
    batchId,
    outcome: "triggered",
    method: "oracle_finalized",
    evidenceHash: "44".repeat(32),
    txHash: "66".repeat(32),
  });

  app = buildApp({ logger: false, db, network: "testnet" });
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

describe("API public routes", () => {
  it("serves aggregate figures without auth or PII", async () => {
    const server = requireApp();
    const response = await server.inject({ method: "GET", url: "/api/public/summary" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toStrictEqual({
      batches: { total: 1, byStatus: { triggered: 1 } },
      farmersCovered: 1,
      totalPaidStroops: "250000000",
      totalLiabilityStroops: "250000000",
      network: "testnet",
    });
    expect(response.body).not.toContain(WALLET);
  });

  it("lists batches with counts and hashes only", async () => {
    const server = requireApp();
    const response = await server.inject({ method: "GET", url: "/api/public/batches" });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      batches: Array<Record<string, unknown>>;
      network: string;
    };
    expect(body.network).toBe("testnet");
    expect(body.batches).toHaveLength(1);
    expect(body.batches[0]).toStrictEqual({
      id: expect.any(String),
      seasonName: "public-test",
      status: "triggered",
      enrollmentCount: 1,
      payoutAmountStroops: "250000000",
      totalLiabilityStroops: "250000000",
      evaluationAt: "2027-06-01T00:00:00.000Z",
      onchainBatchId: "7",
      merkleRoot: "33".repeat(32),
    });
    expect(response.body).not.toContain(WALLET);
  });

  it("serves one batch without PII", async () => {
    const server = requireApp();
    const list = await server.inject({ method: "GET", url: "/api/public/batches" });
    const batches = (list.json() as { batches: Array<{ id: string }> }).batches;
    const id = batches[0]?.id;
    if (!id) {
      throw new Error("Expected one seeded public batch.");
    }

    const response = await server.inject({ method: "GET", url: `/api/public/batches/${id}` });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { batch: Record<string, unknown>; network: string };
    expect(body.network).toBe("testnet");
    expect(body.batch).toMatchObject({
      id,
      seasonName: "public-test",
      enrollmentCount: 1,
      thresholdMmX100: 20_000,
      proposal: {
        rainfallMmX100: 4600,
        status: "finalized",
        txHash: "55".repeat(32),
      },
      resolution: {
        outcome: "triggered",
        method: "oracle_finalized",
        evidenceHash: "44".repeat(32),
        txHash: "66".repeat(32),
      },
    });
    expect(response.body).not.toContain(WALLET);

    const missing = await server.inject({
      method: "GET",
      url: `/api/public/batches/${randomUUID()}`,
    });
    expect(missing.statusCode).toBe(404);
  });

  it("rejects bad limits", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: "/api/public/batches?limit=500",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "INVALID_LIMIT" } });
  });
});
