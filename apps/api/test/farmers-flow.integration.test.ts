import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  createDb,
  orgMembers,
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
const WALLET_A = "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR";
const WALLET_B = "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U";

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";
let userId = "";
let agentId = "";

function auth(): { authorization: string } {
  return { authorization: "Bearer admin-token" };
}

function agentAuth(): { authorization: string } {
  return { authorization: "Bearer agent-token" };
}

function farmerPayload(org: string, overrides: Record<string, unknown> = {}) {
  return {
    orgId: org,
    externalRef: "FARM-100",
    fullName: "Wanjiku Demo",
    phone: "+254700000100",
    lat: 1.52,
    lon: 37.24,
    payoutAddress: WALLET_A,
    payoutProvider: "demo-wallet",
    consent: {
      version: "v1",
      language: "en",
      method: "written",
      capturedAt: "2026-12-01T09:00:00Z",
    },
    ...overrides,
  };
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_farmer_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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

describe("API single farmer create", () => {
  it("creates a farmer and audits the actor", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const response = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: auth(),
      payload: farmerPayload(orgId),
    });

    expect(response.statusCode).toBe(201);
    const body = response.json() as {
      farmer: { externalRef: string; displayName: string; maskedPhone: string; status: string };
      warnings: string[];
    };
    expect(body.farmer).toMatchObject({
      externalRef: "FARM-100",
      displayName: "Wanjiku Demo",
      status: "active",
    });
    expect(body.farmer.maskedPhone).toContain("****");
    expect(body.warnings).toStrictEqual([]);
    expect(response.body).not.toContain("+254700000100");

    const audits = await db.select().from(auditLog).where(eq(auditLog.action, "farmers.created"));
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorType: "user", actorId: userId, orgId });
  });

  it("rejects farmer writes from an org_agent", async () => {
    const server = requireApp();
    const create = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: agentAuth(),
      payload: farmerPayload(orgId, { externalRef: "FARM-AGENT" }),
    });
    expect(create.statusCode).toBe(403);
    const bulk = await server.inject({
      method: "POST",
      url: "/api/farmers/import",
      headers: agentAuth(),
      payload: { orgId, csv: "external_ref,full_name,phone,lat,lon,payout_address,payout_provider\nFARM-CSV,Agent Farmer,+254700000199,1.52,37.24,GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U,demo-wallet" },
    });
    expect(bulk.statusCode).toBe(403);
  });

  it("rejects duplicate refs and wallets, warns on shared phones", async () => {
    const server = requireApp();

    const duplicateRef = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: auth(),
      payload: farmerPayload(orgId, { payoutAddress: WALLET_B, phone: "+254700000101" }),
    });
    expect(duplicateRef.statusCode).toBe(409);
    expect(duplicateRef.json()).toMatchObject({ error: { code: "DUPLICATE_FARMER" } });

    const duplicateWallet = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: auth(),
      payload: farmerPayload(orgId, {
        externalRef: "FARM-101",
        phone: "+254700000102",
      }),
    });
    expect(duplicateWallet.statusCode).toBe(409);
    expect(duplicateWallet.json()).toMatchObject({ error: { code: "DUPLICATE_WALLET" } });

    const sharedPhone = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: auth(),
      payload: farmerPayload(orgId, {
        externalRef: "FARM-102",
        payoutAddress: WALLET_B,
      }),
    });
    expect(sharedPhone.statusCode).toBe(201);
    const sharedBody = sharedPhone.json() as { warnings: string[] };
    expect(sharedBody.warnings).toHaveLength(1);
  });

  it("rejects cross-org creates", async () => {
    const server = requireApp();
    const response = await server.inject({
      method: "POST",
      url: "/api/farmers",
      headers: auth(),
      payload: farmerPayload(randomUUID()),
    });
    expect(response.statusCode).toBe(403);
  });
});
