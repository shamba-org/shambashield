import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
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
import { parseWorkerEnv, type WorkerEnv } from "../src/env.ts";
import { buildJobHandlers, WorkerConfigError } from "../src/handlers.ts";
import { JOB_NAMES } from "../src/lib/jobs.ts";
import { drizzleCashoutStore } from "../src/payouts/cashout-store.ts";
import { seedClaimFixture } from "./db-fixtures.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

interface CapturedRequest {
  method: string;
  url: string;
  authorization: string | undefined;
  idempotencyKey: string | undefined;
  body: string;
}

let adminHandle: DbHandle;
let testHandle: DbHandle;
let testDatabaseUrl = "";
let databaseName = "";
let db: Database;

const partner = {
  requests: [] as CapturedRequest[],
  statuses: new Map<string, string>(),
  nextId: 0,
};

let partnerServer: ReturnType<typeof createServer>;
let partnerPort = 0;

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ??
      process.env["DATABASE_URL"] ??
      DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the cash-out handler test on a non-local Postgres host.");
  }
  databaseName = `shambashield_cashout_handlers_${process.pid}_${randomBytes(4).toString("hex")}`;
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

  partnerServer = createServer((request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      partner.requests.push({
        method: request.method ?? "",
        url: request.url ?? "",
        authorization: request.headers.authorization,
        idempotencyKey: request.headers["idempotency-key"] as string | undefined,
        body,
      });
      const send = (status: number, payload: unknown) => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(payload));
      };
      if (request.method === "POST" && request.url === "/cashouts") {
        partner.nextId += 1;
        const externalId = `local-ext-${partner.nextId}`;
        partner.statuses.set(externalId, "processing");
        send(200, { externalId, status: "processing" });
        return;
      }
      if (request.method === "GET" && request.url?.startsWith("/cashouts/")) {
        const externalId = decodeURIComponent(request.url.slice("/cashouts/".length));
        const status = partner.statuses.get(externalId);
        if (!status) {
          send(404, { error: "not found" });
          return;
        }
        send(200, { externalId, status });
        return;
      }
      send(404, { error: "not found" });
    });
  });
  await new Promise<void>((resolve) => partnerServer.listen(0, "127.0.0.1", resolve));
  const address = partnerServer.address();
  if (address === null || typeof address === "string") {
    throw new Error("local fake anchor server did not bind a port.");
  }
  partnerPort = address.port;
});

afterAll(async () => {
  if (partnerServer !== undefined) {
    await new Promise<void>((resolve) => {
      partnerServer.close(() => resolve());
      partnerServer.closeAllConnections();
    });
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

function workerEnv(overrides: Record<string, string> = {}): WorkerEnv {
  return parseWorkerEnv({
    NODE_ENV: "test",
    DATABASE_URL: testDatabaseUrl,
    STELLAR_NETWORK: "testnet",
    ...overrides,
  });
}

function anchorEnv(): Record<string, string> {
  return {
    ANCHOR_PROVIDER: "pilot-anchor",
    ANCHOR_BASE_URL: `http://127.0.0.1:${partnerPort}`,
    ANCHOR_API_KEY: "local-key",
    ANCHOR_WEBHOOK_SECRET: "local-secret",
  };
}

describe("cash-out job handlers with a temporary Postgres", () => {
  it("fails with a clear error when anchor config is blank and cash-out work exists", async () => {
    const fixture = await seedClaimFixture(db);
    const handlers = buildJobHandlers(db, workerEnv());
    const requestsBefore = partner.requests.length;

    const submitError = await handlers[JOB_NAMES.cashoutSubmit](null).catch(
      (caught: unknown) => caught,
    );
    expect(submitError).toBeInstanceOf(WorkerConfigError);
    expect((submitError as Error).message).toMatch(
      /ANCHOR_PROVIDER.*required for cashout-submit/i,
    );
    expect(partner.requests).toHaveLength(requestsBefore);

    await db.insert(cashoutRequests).values({
      id: randomUUID(),
      claimId: fixture.claimId,
      provider: "pilot-anchor",
      externalId: "ext-blank",
      status: "pending",
    });

    const pollError = await handlers[JOB_NAMES.cashoutPoll](null).catch(
      (caught: unknown) => caught,
    );
    expect(pollError).toBeInstanceOf(WorkerConfigError);
    expect((pollError as Error).message).toMatch(
      /ANCHOR_PROVIDER.*required for cashout-poll/i,
    );
    expect(partner.requests).toHaveLength(requestsBefore);

    // Remove this fixture so the next test sweeps only its own claim.
    await db.delete(cashoutRequests).where(eq(cashoutRequests.claimId, fixture.claimId));
    await db.update(claims).set({ status: "failed" }).where(eq(claims.id, fixture.claimId));
  });

  it("sweeps submit and poll through the configured local anchor", async () => {
    const fixture = await seedClaimFixture(db);
    const handlers = buildJobHandlers(db, workerEnv(anchorEnv()));
    const store = drizzleCashoutStore(db);
    partner.requests.length = 0;

    await expect(handlers[JOB_NAMES.cashoutSubmit](null)).resolves.toStrictEqual({
      action: "swept",
      claims: 1,
      failed: 0,
    });

    const createRequest = partner.requests.find((request) => request.method === "POST");
    expect(createRequest).toBeDefined();
    expect(createRequest).toMatchObject({
      url: "/cashouts",
      authorization: "Bearer local-key",
      idempotencyKey: `cashout:${fixture.claimId}`,
    });
    expect(JSON.parse(createRequest!.body)).toMatchObject({
      claimId: fixture.claimId,
      amountStroops: "250000000",
    });

    const submitted = await store.loadCashoutByClaim(fixture.claimId);
    expect(submitted).toMatchObject({
      claimId: fixture.claimId,
      provider: "pilot-anchor",
      externalId: "local-ext-1",
      status: "pending",
    });

    partner.statuses.set("local-ext-1", "completed");
    await expect(handlers[JOB_NAMES.cashoutPoll](null)).resolves.toStrictEqual({
      action: "swept",
      batches: 1,
      failed: 0,
    });

    const polled = partner.requests.find((request) => request.method === "GET");
    expect(polled).toMatchObject({
      url: "/cashouts/local-ext-1",
      authorization: "Bearer local-key",
    });
    await expect(store.loadCashoutByClaim(fixture.claimId)).resolves.toMatchObject({
      externalId: "local-ext-1",
      status: "paid",
    });
  });
});
