import { z } from "zod";

function optionalNonEmpty(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const optionalString = z.preprocess(optionalNonEmpty, z.string().min(1).optional());
const optionalUrl = z.preprocess(optionalNonEmpty, z.string().url().optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  STELLAR_NETWORK: z.enum(["local", "testnet", "mainnet"]).default("testnet"),
  STELLAR_RPC_URL: z.string().url().default("https://soroban-testnet.stellar.org"),
  STELLAR_NETWORK_PASSPHRASE: optionalString,
  COVER_POOL_CONTRACT_ID: optionalString,
  USDC_SAC_ADDRESS: optionalString,
  /** Raw weather snapshots. Relative paths resolve from the repository root. */
  WEATHER_SNAPSHOT_DIR: z.string().min(1).default("snapshots/weather"),
  /** Snapshot mode reads prepared files; live mode calls ClimateSERV and NASA POWER. */
  WEATHER_MODE: z.enum(["snapshot", "live"]).default("snapshot"),
  WEATHER_HTTP_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  /** Horizon endpoint for keeper balance alerts. */
  HORIZON_URL: optionalUrl,
  /** Keeper Stellar secret for finalize, claim, and oracle transaction jobs. */
  KEEPER_SECRET: optionalString,
  /** Keeper public address for alerts. Derived from KEEPER_SECRET when omitted. */
  KEEPER_ADDRESS: optionalString,
  /** Three oracle signer HTTP endpoints and Ed25519 public keys (64 hex chars). */
  ORACLE_SIGNER_1_URL: optionalUrl,
  ORACLE_SIGNER_1_KEY: optionalString,
  ORACLE_SIGNER_2_URL: optionalUrl,
  ORACLE_SIGNER_2_KEY: optionalString,
  ORACLE_SIGNER_3_URL: optionalUrl,
  ORACLE_SIGNER_3_KEY: optionalString,
  /** PII key ring. Shared with the API so the re-encryption job can rotate keys. */
  PII_ENCRYPTION_KEY: optionalString,
  PII_ENCRYPTION_KEYS: optionalString,
  PII_ENCRYPTION_KEY_VERSION: optionalString,
  /** Anchor partner HTTP cash-out API. Set all four together, or leave all four blank. */
  ANCHOR_PROVIDER: optionalString,
  ANCHOR_BASE_URL: optionalUrl,
  ANCHOR_API_KEY: optionalString,
  ANCHOR_WEBHOOK_SECRET: optionalString,
  /** Worker HTTP listener. Serves GET /health always and anchor webhooks when configured. */
  WORKER_HTTP_HOST: z.string().min(1).default("127.0.0.1"),
  WORKER_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
});

export type WorkerEnv = z.infer<typeof envSchema>;

/** Validate configuration at process start. Fail fast when a value is missing. */
export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return envSchema.parse(source);
}
