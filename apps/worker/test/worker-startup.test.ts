import { describe, expect, it } from "vitest";
import type { PgBoss } from "pg-boss";
import { JOB_NAMES, type JobHandlers, type JobName } from "../src/lib/jobs.ts";
import { parseWorkerEnv } from "../src/env.ts";
import {
  startWorkerRuntime,
  WORKER_SCHEDULES,
  assertWorkerNetwork,
} from "../src/runtime.ts";

function testEnv(network: "testnet" | "mainnet" | "local" = "testnet") {
  return parseWorkerEnv({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://unused:unused@127.0.0.1:5432/unused",
    STELLAR_NETWORK: network,
  });
}

function fakeBoss() {
  const events: string[] = [];
  const queues: Array<{ name: string; options: unknown }> = [];
  const schedules: Array<{
    name: string;
    cron: string;
    data: object | null | undefined;
    options: unknown;
  }> = [];
  const handlers = new Map<
    string,
    (jobs: Array<{ data: unknown }>) => Promise<unknown>
  >();
  const boss = {
    start: async () => {
      events.push("start");
      return boss;
    },
    createQueue: async (name: string, options: unknown) => {
      events.push(`queue:${name}`);
      queues.push({ name, options });
    },
    schedule: async (
      name: string,
      cron: string,
      data?: object | null,
      options?: unknown,
    ) => {
      events.push(`schedule:${name}`);
      schedules.push({ name, cron, data, options });
    },
    work: async (
      name: string,
      _options: unknown,
      handler: (jobs: Array<{ data: unknown }>) => Promise<unknown>,
    ) => {
      events.push(`work:${name}`);
      handlers.set(name, handler);
      return `worker-${name}`;
    },
    stop: async () => {
      events.push("stop");
    },
  };
  return { boss, events, queues, schedules, handlers };
}

function fakeHandlers() {
  const calls: Array<{ name: JobName; data: unknown }> = [];
  const handlers = {} as JobHandlers;
  for (const name of Object.values(JOB_NAMES)) {
    handlers[name] = async (data: unknown) => {
      calls.push({ name, data });
      return { action: "ok", name };
    };
  }
  return { calls, handlers };
}

describe("assertWorkerNetwork", () => {
  it("allows local and testnet only", () => {
    expect(() => assertWorkerNetwork("local")).not.toThrow();
    expect(() => assertWorkerNetwork("testnet")).not.toThrow();
    expect(() => assertWorkerNetwork("mainnet")).toThrow(/local and Testnet only/i);
  });
});

describe("startWorkerRuntime", () => {
  it("starts pg-boss, registers every queue worker, and schedules all jobs", async () => {
    const { boss, events, queues, schedules, handlers: workers } = fakeBoss();
    const { calls, handlers } = fakeHandlers();

    const runtime = await startWorkerRuntime({
      env: testEnv("testnet"),
      boss: boss as unknown as PgBoss,
      handlers,
      logger: () => {},
    });

    expect(events[0]).toBe("start");
    const queueNames = Object.values(JOB_NAMES);
    expect(queues.map((queue) => queue.name)).toStrictEqual(queueNames);
    expect([...workers.keys()].sort()).toStrictEqual([...queueNames].sort());
    expect(schedules.map((entry) => entry.name)).toStrictEqual(
      WORKER_SCHEDULES.map((entry) => entry.name),
    );
    expect(schedules.find((entry) => entry.name === JOB_NAMES.chainSync)).toMatchObject({
      cron: "*/10 * * * * *",
      options: { precision: "second" },
    });

    for (const name of queueNames) {
      const worker = workers.get(name);
      expect(worker).toBeTypeOf("function");
      await worker?.([{ data: null }]);
    }
    expect(calls.map((call) => call.name).sort()).toStrictEqual([...queueNames].sort());

    await runtime.stop();
    expect(events.at(-1)).toBe("stop");
  });

  it("handles job payloads and logs failures without hiding them", async () => {
    const { boss, handlers: workers } = fakeBoss();
    const { calls, handlers } = fakeHandlers();
    const logs: Array<Record<string, unknown>> = [];
    handlers[JOB_NAMES.chainSync] = async (data) => {
      calls.push({ name: JOB_NAMES.chainSync, data });
      throw new Error("rpc down");
    };

    await startWorkerRuntime({
      env: testEnv("testnet"),
      boss: boss as unknown as PgBoss,
      handlers,
      logger: (entry) => logs.push(entry),
    });

    const worker = workers.get(JOB_NAMES.chainSync);
    await expect(worker?.([{ data: { batchId: "batch-1" } }])).rejects.toThrow("rpc down");
    expect(calls).toStrictEqual([
      { name: JOB_NAMES.chainSync, data: { batchId: "batch-1" } },
    ]);
    expect(logs.some((entry) => entry.level === "error")).toBe(true);
  });

  it("refuses Mainnet before starting pg-boss", async () => {
    const { boss, events } = fakeBoss();
    const { handlers } = fakeHandlers();

    await expect(
      startWorkerRuntime({
        env: testEnv("mainnet"),
        boss: boss as unknown as PgBoss,
        handlers,
        logger: () => {},
      }),
    ).rejects.toThrow(/local and Testnet only/i);
    expect(events).toStrictEqual([]);
  });
});
