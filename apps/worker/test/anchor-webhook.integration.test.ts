import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  cashoutRequests,
  claims,
  createDb,
  type Database,
  type DbHandle,
} from "@shambashield/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleCashoutStore } from "../src/payouts/cashout-store.ts";
import {
  ANCHOR_SIGNATURE_HEADER,
  ANCHOR_TIMESTAMP_HEADER,
  ANCHOR_WEBHOOK_PATH,
  startAnchorWebhookServer,
  type StartedAnchorWebhookServer,
} from "../src/webhooks/server.ts";
import { seedClaimFixture } from "./db-fixtures.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const WEBHOOK_SECRET = "local-webhook-secret";

let adminHandle: DbHandle;
let testHandle: DbHandle;
let testDatabaseUrl = "";
let databaseName = "";
let db: Database;
let server: StartedAnchorWebhookServer;

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ??
      process.env["DATABASE_URL"] ??
      DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the anchor webhook test on a non-local Postgres host.");
  }
  databaseName = `shambashield_anchor_webhook_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;
  testDatabaseUrl = testUrl.toString();

  adminHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  testHandle = createDb(testDatabaseUrl);
  db = testHandle.db;
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  server = await startAnchorWebhookServer({
    anchor: {
      provider: "pilot-anchor",
      baseUrl: "https://anchor.example/api",
      apiKey: "local-key",
      webhookSecret: WEBHOOK_SECRET,
    },
    // The worker supports local and Testnet only. This test uses Testnet.
    network: "testnet",
    store: drizzleCashoutStore(db),
    host: "127.0.0.1",
    port: 0,
    logger: () => {},
  });
});

afterAll(async () => {
  if (server !== undefined) {
    await server.stop();
  }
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

function sign(timestamp: string, rawBody: string): string {
  return createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest("hex");
}

async function sendSignedWebhook(payload: {
  claimId: string;
  externalId: string;
  status: string;
}): Promise<Response> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify(payload);
  return fetch(`${server.url}${ANCHOR_WEBHOOK_PATH}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [ANCHOR_SIGNATURE_HEADER]: `sha256=${sign(timestamp, rawBody)}`,
      [ANCHOR_TIMESTAMP_HEADER]: timestamp,
    },
    body: rawBody,
  });
}

describe("anchor webhook with a temporary Postgres", () => {
  it("marks a stored cash-out paid without changing the claim", async () => {
    const fixture = await seedClaimFixture(db);
    const externalId = `ext-paid-${randomUUID().slice(0, 8)}`;
    await db.insert(cashoutRequests).values({
      id: randomUUID(),
      claimId: fixture.claimId,
      provider: "pilot-anchor",
      externalId,
      status: "pending",
    });

    const response = await sendSignedWebhook({
      claimId: fixture.claimId,
      externalId,
      status: "completed",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      action: "updated",
      claimId: fixture.claimId,
      externalId,
      status: "paid",
    });

    const store = drizzleCashoutStore(db);
    await expect(store.loadCashoutByClaim(fixture.claimId)).resolves.toMatchObject({
      provider: "pilot-anchor",
      externalId,
      status: "paid",
    });
    const claimRows = await db
      .select({ status: claims.status })
      .from(claims)
      .where(eq(claims.id, fixture.claimId));
    expect(claimRows[0]?.status).toBe("confirmed");
  });

  it("records a signed reversal against the stored cash-out", async () => {
    const fixture = await seedClaimFixture(db);
    const externalId = `ext-rev-${randomUUID().slice(0, 8)}`;
    await db.insert(cashoutRequests).values({
      id: randomUUID(),
      claimId: fixture.claimId,
      provider: "pilot-anchor",
      externalId,
      status: "paid",
    });

    const response = await sendSignedWebhook({
      claimId: fixture.claimId,
      externalId,
      status: "refunded",
    });

    expect(response.status).toBe(200);
    const store = drizzleCashoutStore(db);
    await expect(store.loadCashoutByClaim(fixture.claimId)).resolves.toMatchObject({
      externalId,
      status: "reversed",
    });
    const claimRows = await db
      .select({ status: claims.status })
      .from(claims)
      .where(eq(claims.id, fixture.claimId));
    expect(claimRows[0]?.status).toBe("confirmed");
  });
});
