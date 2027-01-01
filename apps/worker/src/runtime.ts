import type { Database } from "@shambashield/db";
import type { PgBoss } from "pg-boss";
import type { WorkerEnv } from "./env.ts";
import { buildJobHandlers, type JobHandler } from "./handlers.ts";
import { JOB_NAMES, type JobHandlers, type JobName } from "./lib/jobs.ts";

export interface ScheduleDefinition {
  name: JobName;
  cron: string;
  options?: { precision?: "minute" | "second"; missed?: "skip" | "once" };
}

/** Recurring worker work. Batch-scoped queues sweep the database when data is empty. */
export const WORKER_SCHEDULES: readonly ScheduleDefinition[] = [
  { name: JOB_NAMES.weatherEvaluate, cron: "*/5 * * * *" },
  { name: JOB_NAMES.oraclePropose, cron: "*/5 * * * *" },
  {
    name: JOB_NAMES.chainSync,
    cron: "*/10 * * * * *",
    options: { precision: "second" },
  },
  { name: JOB_NAMES.finalizeReady, cron: "* * * * *" },
  { name: JOB_NAMES.claimKeeper, cron: "* * * * *" },
  { name: JOB_NAMES.cashoutSubmit, cron: "*/5 * * * *" },
  { name: JOB_NAMES.cashoutPoll, cron: "*/5 * * * *" },
  { name: JOB_NAMES.reconcile, cron: "0 * * * *", options: { missed: "once" } },
  { name: JOB_NAMES.alertUnresolved, cron: "15 * * * *", options: { missed: "once" } },
  { name: JOB_NAMES.maintenance, cron: "*/15 * * * *", options: { missed: "once" } },
  { name: JOB_NAMES.reencryptPii, cron: "30 * * * *", options: { missed: "once" } },
];

const QUEUE_OPTIONS = {
  retryLimit: 3,
  retryDelay: 15,
  retryBackoff: true,
  expireInSeconds: 300,
  deleteAfterSeconds: 3_600,
} as const;

export type WorkerLogger = (entry: Record<string, unknown>) => void;

function defaultLogger(entry: Record<string, unknown>): void {
  console.log(JSON.stringify({ service: "worker", ...entry }));
}

/** The pilot worker must never talk to Mainnet. */
export function assertWorkerNetwork(network: string): void {
  if (network !== "local" && network !== "testnet") {
    throw new Error(
      "Worker supports Stellar local and Testnet only. Set STELLAR_NETWORK to testnet or local.",
    );
  }
}

export interface StartWorkerRuntimeOptions {
  env: WorkerEnv;
  boss: PgBoss;
  db?: Database;
  handlers?: JobHandlers;
  logger?: WorkerLogger;
}

export interface WorkerRuntime {
  /** Gracefully stops pg-boss workers and schedules. Caller closes the DB pool. */
  stop(): Promise<void>;
}

/**
 * Start pg-boss, register one worker per job queue, and apply the schedules.
 * The database is only read when a job runs; startup does not scan or sign.
 */
export async function startWorkerRuntime(
  options: StartWorkerRuntimeOptions,
): Promise<WorkerRuntime> {
  assertWorkerNetwork(options.env.STELLAR_NETWORK);
  const logger = options.logger ?? defaultLogger;
  let handlers = options.handlers;
  if (!handlers) {
    if (!options.db) {
      throw new Error("startWorkerRuntime needs a database or injected handlers.");
    }
    handlers = buildJobHandlers(options.db, options.env);
  }

  await options.boss.start();
  try {
    for (const name of Object.values(JOB_NAMES)) {
      await options.boss.createQueue(name, QUEUE_OPTIONS);
    }
    for (const name of Object.values(JOB_NAMES)) {
      const handler: JobHandler = handlers[name];
      await options.boss.work(
        name,
        { batchSize: 1, pollingIntervalSeconds: 1 },
        async (jobs) => {
          const job = jobs[0];
          if (!job) {
            return null;
          }
          try {
            return await handler(job.data ?? null);
          } catch (error) {
            logger({ level: "error", job: name, err: String(error) });
            throw error;
          }
        },
      );
    }
    for (const schedule of WORKER_SCHEDULES) {
      await options.boss.schedule(
        schedule.name,
        schedule.cron,
        null,
        schedule.options,
      );
    }
  } catch (error) {
    await options.boss.stop({ graceful: false, close: true });
    throw error;
  }

  logger({
    level: "info",
    message: "Worker started",
    network: options.env.STELLAR_NETWORK,
    queues: Object.values(JOB_NAMES),
    schedules: WORKER_SCHEDULES.map((schedule) => ({
      queue: schedule.name,
      cron: schedule.cron,
    })),
  });

  return {
    stop: async () => {
      await options.boss.stop({ graceful: true, timeout: 30 });
    },
  };
}
