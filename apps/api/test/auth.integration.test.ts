import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  createDb,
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
import type { SessionVerifier } from "../src/plugins/auth.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

const TOKENS = {
  admin: "admin-token",
  agent: "agent-token",
  outsider: "outsider-token",
} as const;

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";
let otherOrgId = "";
let agentId = "";
let outsiderId = "";

function auth(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_auth_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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

  const db = testHandle.db;
  agentId = randomUUID();
  outsiderId = randomUUID();
  await db.insert(users).values([
    { id: agentId, email: "agent@shambashield.test", name: "Agent", status: "active" },
    { id: outsiderId, email: "outsider@shambashield.test", name: "Outsider", status: "active" },
  ]);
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

  const verifier: SessionVerifier = {
    verify: async (token: string) => {
      if (token === TOKENS.admin) {
        return { userId: seed.userId, email: "demo-agent@shambashield.test" };
      }
      if (token === TOKENS.agent) {
        return { userId: agentId, email: "agent@shambashield.test" };
      }
      if (token === TOKENS.outsider) {
        return { userId: outsiderId, email: "outsider@shambashield.test" };
      }
      return null;
    },
  };
  app = buildApp({
    logger: false,
    db,
    network: "testnet",
    verifier,
    opsAdminEmails: ["demo-agent@shambashield.test"],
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

describe("API auth and org scoping", () => {
  it("rejects missing, malformed, and unknown tokens", async () => {
    const server = requireApp();

    const missing = await server.inject({ method: "GET", url: "/api/orgs" });
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toMatchObject({ error: { code: "UNAUTHORIZED" } });

    const malformed = await server.inject({
      method: "GET",
      url: "/api/orgs",
      headers: { authorization: "Token abc" },
    });
    expect(malformed.statusCode).toBe(401);

    const unknown = await server.inject({
      method: "GET",
      url: "/api/orgs",
      headers: auth("nope"),
    });
    expect(unknown.statusCode).toBe(401);
  });

  it("scopes organizations to the caller's memberships", async () => {
    const server = requireApp();

    const admin = await server.inject({
      method: "GET",
      url: "/api/orgs",
      headers: auth(TOKENS.admin),
    });
    expect(admin.statusCode).toBe(200);
    const adminBody = admin.json() as { organizations: Array<{ id: string }> };
    expect(adminBody.organizations.map((org) => org.id)).toStrictEqual([orgId]);

    const outsider = await server.inject({
      method: "GET",
      url: "/api/orgs",
      headers: auth(TOKENS.outsider),
    });
    expect(outsider.statusCode).toBe(200);
    expect((outsider.json() as { organizations: unknown[] }).organizations).toStrictEqual([]);

    const crossOrg = await server.inject({
      method: "GET",
      url: `/api/orgs/${otherOrgId}`,
      headers: auth(TOKENS.admin),
    });
    expect(crossOrg.statusCode).toBe(403);
    expect(crossOrg.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  });

  it("lets agents read but not create batches", async () => {
    const server = requireApp();

    const list = await server.inject({
      method: "GET",
      url: `/api/farmers?orgId=${orgId}`,
      headers: auth(TOKENS.agent),
    });
    expect(list.statusCode).toBe(200);

    const create = await server.inject({
      method: "POST",
      url: "/api/batches",
      headers: auth(TOKENS.agent),
      payload: {
        orgId,
        seasonName: "Agent Batch",
        gridCellId: "chirps-0.05:1830:4344",
        timezone: "Africa/Nairobi",
        seasonStart: "2027-03-01T00:00:00Z",
        seasonEnd: "2027-05-31T23:59:59Z",
        evaluationAt: "2027-06-15T23:59:59Z",
        thresholdMmX100: 8000,
        payoutAmountStroops: "100000000",
        premiumStroops: "0",
      },
    });
    expect(create.statusCode).toBe(403);
    expect(create.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  });

  it("gates ops routes on the admin allow-list", async () => {
    const server = requireApp();

    const agent = await server.inject({
      method: "GET",
      url: "/api/ops/health",
      headers: auth(TOKENS.agent),
    });
    expect(agent.statusCode).toBe(403);

    // The allow-listed admin passes the gate and reaches the health body.
    const admin = await server.inject({
      method: "GET",
      url: "/api/ops/health",
      headers: auth(TOKENS.admin),
    });
    expect(admin.statusCode).toBe(200);
    expect(admin.json()).toMatchObject({
      network: "testnet",
      chain: { configured: false },
    });
  });

  it("attributes PII reads to the calling user in the audit log", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const list = await server.inject({
      method: "GET",
      url: `/api/farmers?orgId=${orgId}`,
      headers: auth(TOKENS.agent),
    });
    expect(list.statusCode).toBe(200);

    const rows = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "farmers.listed"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[rows.length - 1]).toMatchObject({
      actorType: "user",
      actorId: agentId,
      orgId,
    });
  });
});
