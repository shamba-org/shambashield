import { fileURLToPath } from "node:url";
import { createDb } from "@shambashield/db";
import { buildApp } from "./app.ts";
import { parseApiEnv } from "./env.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseApiEnv();
if (env.STELLAR_NETWORK !== "testnet") {
  throw new Error("This local slice supports Stellar Testnet only. Set STELLAR_NETWORK=testnet.");
}

// No session verifier is wired until the web app ships its Auth.js
// session reader, so protected routes fail closed with 401.
const opsAdminEmails = (env.OPS_ADMIN_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter((email) => email !== "");

const dbHandle = createDb(env.DATABASE_URL);
const app = buildApp({
  logger: true,
  db: dbHandle.db,
  network: env.STELLAR_NETWORK,
  opsAdminEmails,
});

app
  .listen({ host: env.HOST, port: env.PORT })
  .then((address) => {
    app.log.info({ address, network: env.STELLAR_NETWORK }, "ShambaShield API is listening");
  })
  .catch(async (error: unknown) => {
    app.log.error({ err: error }, "API failed to start");
    await dbHandle.close();
    process.exit(1);
  });

const shutdown = async () => {
  await app.close();
  await dbHandle.close();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
