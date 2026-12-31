import { fileURLToPath } from "node:url";
import { createDb } from "@shambashield/db";
import { PgBoss } from "pg-boss";
import { parseWorkerEnv } from "./env.ts";
import { assertWorkerNetwork, startWorkerRuntime } from "./runtime.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseWorkerEnv();
assertWorkerNetwork(env.STELLAR_NETWORK);

const dbHandle = createDb(env.DATABASE_URL);
const boss = new PgBoss(env.DATABASE_URL);

let runtime: Awaited<ReturnType<typeof startWorkerRuntime>>;
try {
  runtime = await startWorkerRuntime({ env, db: dbHandle.db, boss });
} catch (error) {
  console.error(
    JSON.stringify({
      level: "error",
      service: "worker",
      message: "Worker failed to start",
      err: String(error),
    }),
  );
  await dbHandle.close();
  process.exit(1);
}

let stopping = false;
const shutdown = async () => {
  if (stopping) {
    return;
  }
  stopping = true;
  try {
    await runtime.stop();
    await dbHandle.close();
    process.exit(0);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        service: "worker",
        message: "Worker failed to stop cleanly",
        err: String(error),
      }),
    );
    process.exit(1);
  }
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

export { env };
