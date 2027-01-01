import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  cleanupAuthAndWebhookRows,
  createDb,
  loginAttempts,
  webhookEvents,
  type DbHandle,
} from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { drizzleCashoutStore } from "../src/payouts/cashout-store.ts";
import { runMaintenance } from "../src/jobs/maintenance.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let databaseName = "";
let databaseCreated = false;

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the maintenance integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_maintenance_test_${process.pid}_${randomBytes(4).toString("hex")}`;

  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  adminHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;
  testHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterAll(async () => {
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

function requireDb(): DbHandle["db"] {
  if (testHandle === undefined) {
    throw new Error("The maintenance integration database is not ready.");
  }
  return testHandle.db;
}

beforeEach(async () => {
  const db = requireDb();
  await db.delete(loginAttempts);
  await db.delete(webhookEvents);
  await db.delete(auditLog);
});

describe("auth and webhook maintenance", () => {
  it("deletes expired rows and trims the oldest rows above the cap", async () => {
    const db = requireDb();
    const now = new Date("2027-01-01T12:00:00.000Z");
    const expired = new Date(now.getTime() - 60_000);
    const future = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

    await db.insert(loginAttempts).values([
      { key: "expired", count: 1, resetAt: expired },
      { key: "oldest", count: 1, resetAt: future(1) },
      { key: "middle", count: 1, resetAt: future(2) },
      { key: "newest", count: 1, resetAt: future(3) },
    ]);
    await db.insert(webhookEvents).values([
      { id: randomUUID(), provider: "test", signatureHash: "expired", expiresAt: expired },
      {
        id: randomUUID(),
        provider: "test",
        signatureHash: "oldest",
        receivedAt: new Date(now.getTime() - 3_000),
        expiresAt: future(1),
      },
      {
        id: randomUUID(),
        provider: "test",
        signatureHash: "middle",
        receivedAt: new Date(now.getTime() - 2_000),
        expiresAt: future(2),
      },
      {
        id: randomUUID(),
        provider: "test",
        signatureHash: "newest",
        receivedAt: new Date(now.getTime() - 1_000),
        expiresAt: future(3),
      },
    ]);

    const oldRead = new Date(now.getTime() - 100 * 24 * 60 * 60 * 1_000);
    const recentRead = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
    await db.insert(auditLog).values([
      {
        id: randomUUID(),
        actorType: "user",
        actorId: "reader-old",
        orgId: null,
        action: "farmers.listed",
        entityType: "organization",
        entityId: "org-1",
        metadata: {},
        createdAt: oldRead,
      },
      {
        id: randomUUID(),
        actorType: "user",
        actorId: "reader-new",
        orgId: null,
        action: "farmers.listed",
        entityType: "organization",
        entityId: "org-1",
        metadata: {},
        createdAt: recentRead,
      },
      {
        id: randomUUID(),
        actorType: "system",
        actorId: null,
        orgId: null,
        action: "farmers.created",
        entityType: "farmer",
        entityId: "farmer-old",
        metadata: {},
        createdAt: oldRead,
      },
    ]);

    const result = await cleanupAuthAndWebhookRows(db, now, {
      loginAttemptsMaxRows: 2,
      webhookEventsMaxRows: 2,
    });
    expect(result).toStrictEqual({
      expiredLoginAttempts: 1,
      trimmedLoginAttempts: 1,
      expiredWebhookEvents: 1,
      trimmedWebhookEvents: 1,
      expiredReadAuditLogs: 1,
    });

    const attempts = await db.select({ key: loginAttempts.key }).from(loginAttempts);
    expect(attempts.map((row) => row.key).sort()).toStrictEqual(["middle", "newest"]);
    const events = await db
      .select({ hash: webhookEvents.signatureHash })
      .from(webhookEvents);
    expect(events.map((row) => row.hash).sort()).toStrictEqual(["middle", "newest"]);
    const audits = await db
      .select({ action: auditLog.action, actorId: auditLog.actorId })
      .from(auditLog);
    expect(audits).toStrictEqual([
      { action: "farmers.listed", actorId: "reader-new" },
      { action: "farmers.created", actorId: null },
    ]);
  });

  it("cleans expired webhook signatures on write, caps rows, and rejects newest replay", async () => {
    const db = requireDb();
    const now = new Date("2027-01-01T12:00:00.000Z");
    const future = new Date(now.getTime() + 10 * 60_000);
    const store = drizzleCashoutStore(db, { maxWebhookEvents: 2 });

    await db.insert(webhookEvents).values({
      id: randomUUID(),
      provider: "test",
      signatureHash: "expired",
      expiresAt: new Date(now.getTime() - 1_000),
    });
    expect(await store.recordWebhookSignature("test", "sig-1", future, now)).toBe(true);
    expect(await store.recordWebhookSignature("test", "sig-2", future, now)).toBe(true);
    expect(await store.recordWebhookSignature("test", "sig-3", future, now)).toBe(true);

    const rows = await db.select().from(webhookEvents);
    expect(rows).toHaveLength(2);
    const hashes = rows.map((row) => row.signatureHash);
    expect(hashes).not.toContain("expired");
    expect(hashes).toContain("sig-3");
    expect(await store.recordWebhookSignature("test", "sig-3", future, now)).toBe(false);
    expect(await runMaintenance(db, now)).toMatchObject({
      expiredLoginAttempts: 0,
      expiredWebhookEvents: 0,
    });
  });
});
