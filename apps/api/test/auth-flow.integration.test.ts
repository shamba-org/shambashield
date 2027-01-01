import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  DEMO_ORG_ID,
  authCodes,
  coverBatches,
  createDb,
  farmers,
  loginAttempts,
  seedFakeData,
  users,
  type DbHandle,
} from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/build-app.ts";
import type { SessionVerifier } from "../src/plugins/auth.ts";
import {
  createDbLoginThrottle,
  createJwtVerifier,
  hashInviteCode,
} from "../src/services/session.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const SECRET = "integration-test-secret-with-32-chars!!";

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let userId = "";

function opsAuth(): { authorization: string } {
  return { authorization: "Bearer bootstrap-token" };
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_authn_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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
  userId = seed.userId;

  // Bootstrap verifier for the ops-gated invite route; the login
  // flow mints real JWTs asserted against the real verifier below.
  const verifier: SessionVerifier = {
    verify: async (token: string) =>
      token === "bootstrap-token"
        ? { userId, email: "ops@shambashield.test" }
        : null,
  };
  app = buildApp({
    logger: false,
    db: testHandle.db,
    network: "testnet",
    sessionSecret: SECRET,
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

async function issueCode(email: string): Promise<string> {
  const server = requireApp();
  const response = await server.inject({
    method: "POST",
    url: "/api/ops/invites",
    headers: opsAuth(),
    payload: { email },
  });
  expect(response.statusCode).toBe(201);
  const body = response.json() as { code: string };
  expect(body.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/);
  return body.code;
}

describe("API invite login flow", () => {
  beforeEach(async () => {
    await testHandle?.db.delete(loginAttempts);
  });

  it("issues, redeems, and retires a code", async () => {
    const server = requireApp();
    const email = "newbie@shambashield.test";

    const invite = await server.inject({
      method: "POST",
      url: "/api/ops/invites",
      headers: opsAuth(),
      payload: { email },
    });
    expect(invite.statusCode).toBe(201);
    const inviteBody = invite.json() as { userId: string; email: string; code: string };
    expect(inviteBody.email).toBe(email);

    const login = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, code: inviteBody.code },
    });
    expect(login.statusCode).toBe(200);
    const loginBody = login.json() as {
      token: string;
      user: { userId: string; email: string };
    };
    expect(loginBody.user).toStrictEqual({ userId: inviteBody.userId, email });

    // The minted token verifies through the production JWT verifier.
    const verifier = createJwtVerifier(SECRET);
    await expect(verifier.verify(loginBody.token)).resolves.toStrictEqual(loginBody.user);

    const reuse = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, code: inviteBody.code },
    });
    expect(reuse.statusCode).toBe(401);

    // First login activates the invited user.
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const rows = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, inviteBody.userId));
    expect(rows[0]?.status).toBe("active");
  });

  it("rejects a valid token after the user is disabled", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const email = "disable-token@shambashield.test";
    const code = await issueCode(email);
    const login = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, code },
    });
    expect(login.statusCode).toBe(200);
    const body = login.json() as { token: string; user: { userId: string } };
    const verifier = createJwtVerifier(SECRET, db);
    await expect(verifier.verify(body.token)).resolves.toMatchObject({ email });

    await db.update(users).set({ status: "disabled" }).where(eq(users.id, body.user.userId));
    await expect(verifier.verify(body.token)).resolves.toBeNull();
  });

  it("rejects wrong codes, expired codes, and unknown emails", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const email = "expiry@shambashield.test";
    const code = await issueCode(email);
    await db
      .update(authCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(authCodes.codeHash, hashInviteCode(code)));

    const expired = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, code },
    });
    expect(expired.statusCode).toBe(401);

    const wrong = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, code: "AAAAAAAAAAAA" },
    });
    expect(wrong.statusCode).toBe(401);

    const unknown = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "nobody@shambashield.test", code: "AAAAAAAAAAAA" },
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json()).toMatchObject({ error: { code: "INVALID_CREDENTIALS" } });
  });

  it("refuses disabled accounts and throttles brute force", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const disabledId = randomUUID();
    await db.insert(users).values({
      id: disabledId,
      email: "disabled@shambashield.test",
      name: null,
      status: "disabled",
    });

    const disabled = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "disabled@shambashield.test", code: "AAAAAAAAAAAA" },
    });
    expect(disabled.statusCode).toBe(403);

    const throttleEmail = "throttle@shambashield.test";
    for (let i = 0; i < 10; i += 1) {
      const attempt = await server.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: throttleEmail, code: "AAAAAAAAAAAA" },
      });
      expect(attempt.statusCode).toBe(401);
    }
    const blocked = await server.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: throttleEmail, code: "AAAAAAAAAAAA" },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
  });

  it("stores unknown-email failures under one caller key, not one row per email", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const first = `random-${randomUUID()}@example.test`;
    const second = `random-${randomUUID()}@example.test`;
    for (const email of [first, second]) {
      const attempt = await server.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email, code: "AAAAAAAAAAAA" },
      });
      expect(attempt.statusCode).toBe(401);
    }
    const rows = await db
      .select({ key: loginAttempts.key, count: loginAttempts.count })
      .from(loginAttempts);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key.startsWith("unknown:")).toBe(true);
    expect(rows[0]?.key).not.toContain(first);
    expect(rows[0]?.key).not.toContain(second);
    expect(rows[0]?.count).toBe(2);
  });

  it("caps throttle rows on write and removes expired rows", async () => {
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    let nowMs = Date.parse("2027-01-01T12:00:00.000Z");
    const throttle = createDbLoginThrottle(db, 10, 60_000, () => nowMs, 2);
    await throttle.recordFailure("key-a");
    await throttle.recordFailure("key-b");
    await throttle.recordFailure("key-c");
    expect(await db.select({ key: loginAttempts.key }).from(loginAttempts)).toHaveLength(2);

    nowMs += 61_000;
    await throttle.recordFailure("key-d");
    const rows = await db.select({ key: loginAttempts.key }).from(loginAttempts);
    expect(rows.map((row) => row.key)).toStrictEqual(["key-d"]);
  });

  it("gates invites on ops access and login on config", async () => {
    const server = requireApp();

    const anon = await server.inject({
      method: "POST",
      url: "/api/ops/invites",
      payload: { email: "x@shambashield.test" },
    });
    expect(anon.statusCode).toBe(401);

    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const unconfigured = buildApp({ logger: false, db, network: "testnet" });
    try {
      await unconfigured.ready();
      const login = await unconfigured.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email: "x@shambashield.test", code: "AAAAAAAAAAAA" },
      });
      expect(login.statusCode).toBe(503);
      expect(login.json()).toMatchObject({ error: { code: "AUTH_NOT_CONFIGURED" } });
    } finally {
      await unconfigured.close();
    }
  });

  it("serves the caller through /auth/me", async () => {
    const server = requireApp();
    const me = await server.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: opsAuth(),
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toStrictEqual({
      user: { userId, email: "ops@shambashield.test" },
    });
  });

  it("disables demo login without DEMO_LOGIN_EMAIL and issues a valid session when configured", async () => {
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const disabled = buildApp({
      logger: false,
      db,
      network: "testnet",
      sessionSecret: SECRET,
      verifier: createJwtVerifier(SECRET),
    });
    try {
      await disabled.ready();
      const response = await disabled.inject({ method: "POST", url: "/api/auth/demo" });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({ error: { code: "DEMO_LOGIN_DISABLED" } });
    } finally {
      await disabled.close();
    }

    const demoEmail = "demo-agent@shambashield.test";
    const configured = buildApp({
      logger: false,
      db,
      network: "testnet",
      sessionSecret: SECRET,
      verifier: createJwtVerifier(SECRET),
      demoLoginEmail: demoEmail.toUpperCase(),
    });
    try {
      await configured.ready();
      const response = await configured.inject({ method: "POST", url: "/api/auth/demo" });
      expect(response.statusCode).toBe(200);
      const body = response.json() as {
        token: string;
        user: { userId: string; email: string; readOnly?: boolean };
        expiresAt: string;
      };
      expect(body.user).toStrictEqual({ userId, email: demoEmail, readOnly: true });
      expect(Number.isNaN(Date.parse(body.expiresAt))).toBe(false);

      const verifier = createJwtVerifier(SECRET);
      await expect(verifier.verify(body.token)).resolves.toStrictEqual(body.user);
      const dbVerifier = createJwtVerifier(SECRET, db);
      await expect(dbVerifier.verify(body.token)).resolves.toStrictEqual(body.user);
      const me = await configured.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${body.token}` },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toStrictEqual({ user: body.user });

      const invite = await configured.inject({
        method: "POST",
        url: "/api/ops/invites",
        headers: { authorization: `Bearer ${body.token}` },
        payload: { email: "blocked@shambashield.test" },
      });
      expect(invite.statusCode).toBe(403);
      expect(invite.json()).toMatchObject({ error: { code: "READ_ONLY_SESSION" } });

      const batch = await configured.inject({
        method: "POST",
        url: "/api/batches",
        headers: { authorization: `Bearer ${body.token}` },
        payload: {
          orgId: DEMO_ORG_ID,
          seasonName: "Blocked demo batch",
          gridCellId: "chirps-0.05:1830:4344",
          timezone: "Africa/Nairobi",
          seasonStart: "2027-01-31T00:00:00.000Z",
          seasonEnd: "2027-05-31T23:59:59.000Z",
          evaluationAt: "2027-06-15T23:59:59.000Z",
          thresholdMmX100: 8000,
          payoutAmountStroops: "100000000",
          premiumStroops: "0",
        },
      });
      expect(batch.statusCode).toBe(403);
      expect(batch.json()).toMatchObject({ error: { code: "READ_ONLY_SESSION" } });

      const importFarmers = await configured.inject({
        method: "POST",
        url: "/api/farmers/import",
        headers: { authorization: `Bearer ${body.token}` },
        payload: {
          orgId: DEMO_ORG_ID,
          csv: "external_ref,full_name,phone,lat,lon,grid_cell_id\n",
        },
      });
      expect(importFarmers.statusCode).toBe(403);
      expect(importFarmers.json()).toMatchObject({ error: { code: "READ_ONLY_SESSION" } });

      expect(await db.select({ id: coverBatches.id }).from(coverBatches)).toHaveLength(0);
      expect(await db.select({ id: farmers.id }).from(farmers)).toHaveLength(0);
    } finally {
      await configured.close();
    }
  });

  it("disables demo login when the configured email is not a read-only account", async () => {
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const email = `writable-${randomUUID()}@shambashield.test`;
    await db.insert(users).values({
      id: randomUUID(),
      email,
      name: null,
      status: "active",
      readOnly: false,
    });
    const configured = buildApp({
      logger: false,
      db,
      network: "testnet",
      sessionSecret: SECRET,
      verifier: createJwtVerifier(SECRET, db),
      demoLoginEmail: email,
    });
    try {
      await configured.ready();
      const response = await configured.inject({ method: "POST", url: "/api/auth/demo" });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({ error: { code: "DEMO_LOGIN_UNAVAILABLE" } });
    } finally {
      await configured.close();
    }
  });
});
