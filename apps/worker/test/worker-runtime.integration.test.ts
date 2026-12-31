import { randomBytes } from "node:crypto";
import { createDb, type DbHandle } from "@shambashield/db";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseWorkerEnv } from "../src/env.ts";
import { JOB_NAMES } from "../src/lib/jobs.ts";
import { startWorkerRuntime, WORKER_SCHEDULES } from "../src/runtime.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

let adminHandle: DbHandle;
let testHandle: DbHandle;
let testDatabaseUrl = "";
let databaseName = "";
let databaseCreated = false;

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ??
      process.env["DATABASE_URL"] ??
      DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the worker runtime test on a non-local Postgres host.");
  }
  databaseName = `shambashield_worker_runtime_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;
  testDatabaseUrl = testUrl.toString();

  adminHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;
  testHandle = createDb(testDatabaseUrl);
}, 30_000);

afterAll(async () => {
  if (testHandle !== undefined) {
    await testHandle.close();
  }
  if (adminHandle !== undefined) {
    try {
      if (databaseCreated) {
        await adminHandle.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      }
    } finally {
      await adminHandle.close();
    }
  }
});

describe("worker runtime with real pg-boss", () => {
  it("creates every queue and schedule, then stops cleanly", async () => {
    const env = parseWorkerEnv({
      NODE_ENV: "test",
      DATABASE_URL: testDatabaseUrl,
      STELLAR_NETWORK: "testnet",
    });
    const boss = new PgBoss(env.DATABASE_URL);
    const runtime = await startWorkerRuntime({
      env,
      boss,
      db: testHandle.db,
      logger: () => {},
    });

    try {
      const queueNames = Object.values(JOB_NAMES);
      const queues = (await boss.getQueues()).filter(
        (queue) => !queue.name.startsWith("__pgboss__"),
      );
      expect(queues.map((queue) => queue.name).sort()).toStrictEqual(
        [...queueNames].sort(),
      );
      for (const queue of queues) {
        expect(queue).toMatchObject({
          retryLimit: 3,
          retryDelay: 15,
          retryBackoff: true,
          expireInSeconds: 300,
          deleteAfterSeconds: 3_600,
        });
      }

      const schedules = await boss.getSchedules();
      expect(schedules.map((schedule) => schedule.name).sort()).toStrictEqual(
        WORKER_SCHEDULES.map((schedule) => schedule.name).sort(),
      );
      for (const expected of WORKER_SCHEDULES) {
        const schedule = schedules.find((entry) => entry.name === expected.name);
        expect(schedule).toMatchObject({ name: expected.name, cron: expected.cron });
        if (expected.options?.precision !== undefined) {
          expect(schedule?.options?.precision).toBe(expected.options.precision);
        }
        if (expected.options?.missed !== undefined) {
          expect(schedule?.options?.missed).toBe(expected.options.missed);
        }
      }

      await expect(runtime.stop()).resolves.toBeUndefined();
    } finally {
      await boss.stop({ graceful: false, close: true }).catch(() => {});
    }

    // The app database handle stays usable after the runtime stops.
    const result = await testHandle.pool.query("SELECT 1 AS ok");
    expect(result.rows[0]).toStrictEqual({ ok: 1 });
  }, 30_000);
});
