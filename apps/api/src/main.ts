import { fileURLToPath } from "node:url";
import { createDb } from "@shambashield/db";
import { networkPassphraseFor, type StellarConfig } from "@shambashield/stellar";
import { buildApp } from "./build-app.ts";
import { parseApiEnv } from "./env.ts";
import { createJwtVerifier } from "./services/session.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const env = parseApiEnv();
if (env.STELLAR_NETWORK !== "testnet") {
  throw new Error("This local slice supports Stellar Testnet only. Set STELLAR_NETWORK=testnet.");
}

// No session secret means no verifier and no logins: protected
// routes fail closed with 401 until the secret is configured.
const sessionSecret =
  env.AUTH_SESSION_SECRET && env.AUTH_SESSION_SECRET.length >= 32
    ? env.AUTH_SESSION_SECRET
    : undefined;
if (env.AUTH_SESSION_SECRET && !sessionSecret) {
  throw new Error("AUTH_SESSION_SECRET must be at least 32 characters.");
}
const opsAdminEmails = (env.OPS_ADMIN_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter((email) => email !== "");
const demoLoginEmail = (env.DEMO_LOGIN_EMAIL ?? "").trim().toLowerCase() || undefined;

const stellar: StellarConfig = {
  network: env.STELLAR_NETWORK,
  rpcUrl: env.STELLAR_RPC_URL,
  networkPassphrase:
    env.STELLAR_NETWORK_PASSPHRASE ?? networkPassphraseFor(env.STELLAR_NETWORK),
  coverPoolContractId: env.COVER_POOL_CONTRACT_ID ?? null,
  usdcSacAddress: env.USDC_SAC_ADDRESS ?? null,
};

const dbHandle = createDb(env.DATABASE_URL);
const app = buildApp({
  logger: true,
  db: dbHandle.db,
  network: env.STELLAR_NETWORK,
  stellar,
  sessionSecret,
  verifier: sessionSecret ? createJwtVerifier(sessionSecret, dbHandle.db) : undefined,
  opsAdminEmails,
  demoLoginEmail,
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
