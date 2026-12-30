#!/usr/bin/env tsx
/**
 * Check that required environment variables are present.
 * This is a scaffold check. It does not contact Stellar or PostgreSQL.
 */
import { existsSync } from "node:fs";

const REQUIRED = ["DATABASE_URL"] as const;

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const missing = REQUIRED.filter((name) => !process.env[name]?.trim());

if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

console.log("Required environment variables are present.");
