import { fileURLToPath } from "node:url";
import { createDb } from "@shambashield/db";
import { PgBoss } from "pg-boss";
import { parseWorkerEnv } from "./env.ts";
import { buildWorkerSettings } from "./handlers.ts";
import { drizzleCashoutStore } from "./payouts/cashout-store.ts";
import { assertWorkerNetwork, startWorkerRuntime } from "./runtime.ts";
import { startAnchorWebhookServer } from "./webhooks/server.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseWorkerEnv();
assertWorkerNetwork(env.STELLAR_NETWORK);

const dbHandle = createDb(env.DATABASE_URL);
const boss = new PgBoss(env.DATABASE_URL);

let runtime: Awaited<ReturnType<typeof startWorkerRuntime>> | null = null;
let webhookServer: Awaited<ReturnType<typeof startAnchorWebhookServer>> | null =
  null;
try {
  runtime = await startWorkerRuntime({ env, db: dbHandle.db, boss });
  const settings = buildWorkerSettings(env);
  // The HTTP listener always starts for GET /health. The anchor webhook
  // route returns 503 until all four ANCHOR_* values are configured.
  webhookServer = await startAnchorWebhookServer({
    anchor: settings.anchor,
    network: env.STELLAR_NETWORK,
    store: drizzleCashoutStore(dbHandle.db),
    host: env.WORKER_HTTP_HOST,
    port: env.WORKER_HTTP_PORT,
  });
} catch (error) {
  console.error(
    JSON.stringify({
      level: "error",
      service: "worker",
      message: "Worker failed to start",
      err: String(error),
    }),
  );
  await webhookServer?.stop().catch(() => {});
  await runtime?.stop().catch(() => {});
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
    await webhookServer?.stop();
    await runtime?.stop();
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
