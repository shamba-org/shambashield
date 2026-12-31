#!/usr/bin/env tsx
/**
 * One-off chain backfill: replays CoverPool events from START_LEDGER.
 *
 * The worker resumes from its stored cursor, so a fresh stack starts
 * at the latest ledger and misses earlier events. Run this once after
 * pointing a new database at an existing contract; the worker picks
 * up from the cursor this run stores.
 *
 * Required environment:
 *   START_LEDGER   First ledger to replay (inclusive).
 * Uses DATABASE_URL, STELLAR_RPC_URL, and COVER_POOL_CONTRACT_ID
 * from the environment or the repo-root .env.
 */
import { fileURLToPath } from "node:url";
import { rpc } from "@stellar/stellar-sdk";
import { createDb } from "../packages/db/src/client.ts";
import { drizzleChainSyncStore } from "../apps/worker/src/chain/store.ts";
import { runChainSync } from "../apps/worker/src/jobs/chain-sync.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // .env is optional when variables come from the process environment.
}

const startLedger = Number(process.env["START_LEDGER"]);
if (!Number.isInteger(startLedger) || startLedger < 1) {
  console.error("START_LEDGER must be a positive integer.");
  process.exit(1);
}
const contractId = process.env["COVER_POOL_CONTRACT_ID"]?.trim();
if (!contractId) {
  console.error("COVER_POOL_CONTRACT_ID is not set.");
  process.exit(1);
}

const dbHandle = createDb(process.env["DATABASE_URL"] ?? "");
try {
  const result = await runChainSync({
    store: drizzleChainSyncStore(dbHandle.db),
    server: new rpc.Server(
      process.env["STELLAR_RPC_URL"] ?? "https://soroban-testnet.stellar.org",
    ),
    network: "testnet",
    contractId,
    startLedger,
  });
  console.log(JSON.stringify({ startLedger, ...result }));
} finally {
  await dbHandle.close();
}
