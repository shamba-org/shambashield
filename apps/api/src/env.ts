import { z } from "zod";

function optionalNonEmpty(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

const optionalString = z.preprocess(optionalNonEmpty, z.string().min(1).optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().min(1),
  STELLAR_NETWORK: z.enum(["local", "testnet", "mainnet"]).default("testnet"),
  STELLAR_RPC_URL: z.string().url().default("https://soroban-testnet.stellar.org"),
  STELLAR_NETWORK_PASSPHRASE: optionalString,
  COVER_POOL_CONTRACT_ID: optionalString,
  USDC_SAC_ADDRESS: optionalString,
  OPS_ADMIN_EMAILS: optionalString,
  AUTH_SESSION_SECRET: optionalString,
  DEMO_LOGIN_EMAIL: optionalString,
});

export type ApiEnv = z.infer<typeof envSchema>;

/** Validate configuration at process start. Fail fast when a value is missing. */
export function parseApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return envSchema.parse(source);
}
