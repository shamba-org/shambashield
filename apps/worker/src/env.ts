import { z } from "zod";

function optionalNonEmpty(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const optionalString = z.preprocess(optionalNonEmpty, z.string().min(1).optional());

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
});

export type WorkerEnv = z.infer<typeof envSchema>;

/** Validate configuration at process start. Fail fast when a value is missing. */
export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return envSchema.parse(source);
}
