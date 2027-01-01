import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  createDb,
  farmers,
  organizations,
  type DbHandle,
} from "@shambashield/db";
import {
  decryptPii,
  encryptPii,
} from "@shambashield/shared/pii";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runReencryptPii } from "../src/jobs/reencrypt-pii.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const KEY_V1 = "11".repeat(32);
const KEY_V2 = "22".repeat(32);
const OLD_ENV = {
  NODE_ENV: process.env["NODE_ENV"],
  PII_ENCRYPTION_KEY: process.env["PII_ENCRYPTION_KEY"],
  PII_ENCRYPTION_KEYS: process.env["PII_ENCRYPTION_KEYS"],
  PII_ENCRYPTION_KEY_VERSION: process.env["PII_ENCRYPTION_KEY_VERSION"],
};

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";

function restore(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the PII re-encryption test on a non-local Postgres host.");
  }
  databaseName = `shambashield_pii_test_${process.pid}_${randomBytes(4).toString("hex")}`;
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
  restore("NODE_ENV", OLD_ENV.NODE_ENV);
  restore("PII_ENCRYPTION_KEY", OLD_ENV.PII_ENCRYPTION_KEY);
  restore("PII_ENCRYPTION_KEYS", OLD_ENV.PII_ENCRYPTION_KEYS);
  restore("PII_ENCRYPTION_KEY_VERSION", OLD_ENV.PII_ENCRYPTION_KEY_VERSION);
});

function requireDb(): DbHandle["db"] {
  if (testHandle === undefined) {
    throw new Error("The PII re-encryption integration database is not ready.");
  }
  return testHandle.db;
}

beforeEach(async () => {
  process.env["NODE_ENV"] = "test";
  delete process.env["PII_ENCRYPTION_KEY"];
  process.env["PII_ENCRYPTION_KEYS"] = JSON.stringify({ v1: KEY_V1, v2: KEY_V2 });
  process.env["PII_ENCRYPTION_KEY_VERSION"] = "v1";

  const db = requireDb();
  await db.delete(farmers);
  await db.delete(organizations);
  orgId = randomUUID();
  await db.insert(organizations).values({
    id: orgId,
    name: "PII Test Cooperative",
    country: "Kenya",
    region: "Kilifi",
    settlementAddress: `G${"A".repeat(55)}`,
    status: "active",
  });
});

afterEach(() => {
  restore("NODE_ENV", OLD_ENV.NODE_ENV);
  restore("PII_ENCRYPTION_KEY", OLD_ENV.PII_ENCRYPTION_KEY);
  restore("PII_ENCRYPTION_KEYS", OLD_ENV.PII_ENCRYPTION_KEYS);
  restore("PII_ENCRYPTION_KEY_VERSION", OLD_ENV.PII_ENCRYPTION_KEY_VERSION);
});

async function insertFarmer(
  db: DbHandle["db"],
  externalRef: string,
  fullNameEnc: string,
  phoneEnc: string,
): Promise<void> {
  await db.insert(farmers).values({
    id: randomUUID(),
    orgId,
    externalRef,
    fullNameEnc,
    phoneEnc,
    phoneHash: "a".repeat(64),
    lat: "3.200000",
    lon: "40.000000",
    gridCellId: "chirps-0.05:1830:4344",
    status: "active",
  });
}

describe("PII key-ring re-encryption", () => {
  it("re-encrypts old key versions in batches and is idempotent", async () => {
    const db = requireDb();
    const oldName = encryptPii("Amina Wanjiku");
    const oldPhone = encryptPii("+254700000001");
    const oldMixedName = encryptPii("Grace Mwangi");
    await insertFarmer(db, "F-001", oldName, oldPhone);

    process.env["PII_ENCRYPTION_KEY_VERSION"] = "v2";
    const currentName = encryptPii("Juma Otieno");
    const currentPhone = encryptPii("+254700000002");
    await insertFarmer(db, "F-002", currentName, oldPhone);
    await insertFarmer(db, "F-003", oldMixedName, currentPhone);
    await insertFarmer(db, "F-004", currentName, currentPhone);

    const first = await runReencryptPii(db, { batchSize: 2 });
    expect(first).toStrictEqual({
      activeVersion: "v2",
      scanned: 3,
      reencrypted: 3,
    });

    const rows = await db.select().from(farmers);
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row.fullNameEnc.startsWith("v2.")).toBe(true);
      expect(row.phoneEnc.startsWith("v2.")).toBe(true);
    }
    const byRef = new Map(rows.map((row) => [row.externalRef, row]));
    expect(decryptPii(byRef.get("F-001")!.fullNameEnc)).toBe("Amina Wanjiku");
    expect(decryptPii(byRef.get("F-001")!.phoneEnc)).toBe("+254700000001");
    expect(decryptPii(byRef.get("F-002")!.fullNameEnc)).toBe("Juma Otieno");
    expect(decryptPii(byRef.get("F-003")!.phoneEnc)).toBe("+254700000002");
    expect(byRef.get("F-004")!.fullNameEnc).toBe(currentName);
    expect(byRef.get("F-004")!.phoneEnc).toBe(currentPhone);

    const second = await runReencryptPii(db, { batchSize: 2 });
    expect(second).toStrictEqual({
      activeVersion: "v2",
      scanned: 0,
      reencrypted: 0,
    });
  });
});
