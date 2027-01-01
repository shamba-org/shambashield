import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  cashoutRequests,
  claims,
  coverBatches,
  createDb,
  enrollments,
  farmers,
  orgMembers,
  organizations,
  seedFakeData,
  users,
  type DbHandle,
} from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/build-app.ts";
import { encryptPii } from "../src/lib/pii.ts";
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
let agentId = "";
let otherOrgId = "";
let failedClaimId = "";
let confirmedClaimId = "";
let confirmedBatchId = "";
let activeClaimId = "";
let foreignClaimId = "";

function auth(): { authorization: string } {
  return { authorization: "Bearer admin-token" };
}

function agentAuth(): { authorization: string } {
  return { authorization: "Bearer agent-token" };
}

interface ClaimSeed {
  batchStatus: "triggered" | "active";
  claimStatus: "failed" | "confirmed";
  enrollmentStatus?: "enrolled" | "paid";
}

async function seedClaim(
  db: NonNullable<DbHandle["db"]>,
  seed: ClaimSeed,
  targetOrgId: string = orgId,
): Promise<{ claimId: string; batchId: string }> {
  const farmerId = randomUUID();
  await db.insert(farmers).values({
    id: farmerId,
    orgId: targetOrgId,
    externalRef: `FARM-CLM-${randomUUID().slice(0, 8)}`,
    fullNameEnc: encryptPii("Claim Fixture"),
    phoneEnc: encryptPii("+254700000999"),
    phoneHash: `ph-${randomUUID()}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
    status: "active",
  });
  const batchId = randomUUID();
  await db.insert(coverBatches).values({
    id: batchId,
    orgId: targetOrgId,
    onchainBatchId: BigInt(10_000 + Math.floor(Math.random() * 80_000)),
    seasonName: "claim-test",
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
    status: seed.batchStatus,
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
    status: seed.enrollmentStatus ?? "enrolled",
  });
  const claimId = randomUUID();
  await db.insert(claims).values({
    id: claimId,
    batchId,
    enrollmentId,
    wallet: WALLET,
    amountStroops: 25_0000000n,
    status: seed.claimStatus,
    attempts: seed.claimStatus === "failed" ? 2 : 1,
    failureCode: seed.claimStatus === "failed" ? "SUBMIT_FAILED" : null,
  });
  if (seed.claimStatus === "confirmed") {
    await db.insert(cashoutRequests).values({
      id: randomUUID(),
      claimId,
      provider: "pilot-anchor",
      externalId: `ext-${claimId.slice(0, 8)}`,
      status: "paid",
    });
  }
  return { claimId, batchId };
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_claim_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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
  agentId = randomUUID();
  await db.insert(users).values({
    id: agentId,
    email: "agent@shambashield.test",
    name: "Agent",
    status: "active",
  });
  await db.insert(orgMembers).values({
    id: randomUUID(),
    userId: agentId,
    orgId,
    role: "org_agent",
  });
  otherOrgId = randomUUID();
  await db.insert(organizations).values({
    id: otherOrgId,
    name: "Other Cooperative",
    country: "Kenya",
    region: "Kilifi",
    settlementAddress: "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR",
    status: "active",
  });

  failedClaimId = (await seedClaim(db, { batchStatus: "triggered", claimStatus: "failed" })).claimId;
  const confirmed = await seedClaim(db, { batchStatus: "triggered", claimStatus: "confirmed" });
  confirmedClaimId = confirmed.claimId;
  confirmedBatchId = confirmed.batchId;
  activeClaimId = (await seedClaim(db, { batchStatus: "active", claimStatus: "failed" })).claimId;
  foreignClaimId = (
    await seedClaim(db, { batchStatus: "triggered", claimStatus: "failed" }, otherOrgId)
  ).claimId;

  const verifier: SessionVerifier = {
    verify: async (token: string) => {
      if (token === "admin-token") {
        return { userId, email: "demo-agent@shambashield.test" };
      }
      if (token === "agent-token") {
        return { userId: agentId, email: "agent@shambashield.test" };
      }
      return null;
    },
  };
  app = buildApp({ logger: false, db, network: "testnet", verifier, opsAdminEmails: [] });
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

describe("API claim detail", () => {
  it("returns the claim with its cash-out", async () => {
    const server = requireApp();

    const confirmed = await server.inject({
      method: "GET",
      url: `/api/claims/${confirmedClaimId}`,
      headers: agentAuth(),
    });
    expect(confirmed.statusCode).toBe(200);
    const confirmedBody = confirmed.json() as {
      claim: { status: string; amountStroops: string };
      cashout: { status: string; provider: string } | null;
    };
    expect(confirmedBody.claim).toMatchObject({
      status: "confirmed",
      amountStroops: "250000000",
    });
    expect(confirmedBody.cashout).toMatchObject({ status: "paid", provider: "pilot-anchor" });

    const failed = await server.inject({
      method: "GET",
      url: `/api/claims/${failedClaimId}`,
      headers: auth(),
    });
    expect(failed.statusCode).toBe(200);
    const failedBody = failed.json() as {
      claim: { status: string; failureCode: string; attempts: number };
      cashout: unknown;
    };
    expect(failedBody.claim).toMatchObject({
      status: "failed",
      failureCode: "SUBMIT_FAILED",
      attempts: 2,
    });
    expect(failedBody.cashout).toBeNull();
  });

  it("returns 404 for unknown claims", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: `/api/claims/${randomUUID()}`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { code: "CLAIM_NOT_FOUND" } });
  });

  it("reflects live claim states in the batch payouts", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: `/api/batches/${confirmedBatchId}/payouts`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      payoutStatus: string;
      payouts: Array<{ payoutStatus: string }>;
    };
    expect(body.payoutStatus).toBe("confirmed");
    expect(body.payouts).toHaveLength(1);
    expect(body.payouts[0]?.payoutStatus).toBe("confirmed");
  });

  it("forbids claims from other organizations", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "GET",
      url: `/api/claims/${foreignClaimId}`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  });
});

describe("API claim retry", () => {
  it("re-queues a failed claim and keeps the attempt count", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const response = await server.inject({
      method: "POST",
      url: `/api/claims/${failedClaimId}/retry`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      claim: { status: string; failureCode: string | null; attempts: number };
    };
    expect(body.claim).toMatchObject({ status: "pending", failureCode: null, attempts: 2 });

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, failedClaimId));
    expect(audits.map((row) => row.action)).toStrictEqual(["claim.retry_queued"]);
    expect(audits[0]).toMatchObject({ actorType: "user", actorId: userId, orgId });
  });

  it("rejects retries for confirmed claims, untriggered batches, and agents", async () => {
    const server = requireApp();

    const confirmed = await server.inject({
      method: "POST",
      url: `/api/claims/${confirmedClaimId}/retry`,
      headers: auth(),
    });
    expect(confirmed.statusCode).toBe(409);
    expect(confirmed.json()).toMatchObject({ error: { code: "CLAIM_NOT_FAILED" } });

    const untriggered = await server.inject({
      method: "POST",
      url: `/api/claims/${activeClaimId}/retry`,
      headers: auth(),
    });
    expect(untriggered.statusCode).toBe(409);
    expect(untriggered.json()).toMatchObject({ error: { code: "BATCH_NOT_TRIGGERED" } });

    const agent = await server.inject({
      method: "POST",
      url: `/api/claims/${activeClaimId}/retry`,
      headers: agentAuth(),
    });
    expect(agent.statusCode).toBe(403);
  });
});
