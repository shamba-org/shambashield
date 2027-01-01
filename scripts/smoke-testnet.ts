#!/usr/bin/env tsx
/**
 * Read-only Testnet smoke check for the deployed CoverPool.
 *
 * Reads pool state over RPC and asserts the on-chain config matches
 * the deployment record. Never signs, never writes, never touches keys.
 *
 * Required environment:
 *   COVER_POOL_CONTRACT_ID   Deployed pool contract (C-address).
 *   USDC_SAC_ADDRESS         Pool USDC SAC (C-address).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Horizon } from "@stellar/stellar-sdk";
import { CoverPoolClient } from "../packages/stellar/src/contract-client.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env["STELLAR_RPC_URL"] ?? "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env["HORIZON_URL"] ?? "https://horizon-testnet.stellar.org";

function fail(message: string): never {
  console.error(`smoke: FAIL: ${message}`);
  process.exit(1);
}

function check(name: string, actual: unknown, expected: unknown): void {
  const left = String(actual);
  const right = String(expected);
  if (left !== right) {
    fail(`${name} is ${left}, record says ${right}`);
  }
  console.log(`smoke: ok: ${name} = ${left}`);
}

const contractId = process.env["COVER_POOL_CONTRACT_ID"]?.trim();
const usdcSac = process.env["USDC_SAC_ADDRESS"]?.trim();
if (!contractId) fail("COVER_POOL_CONTRACT_ID is not set");
if (!usdcSac) fail("USDC_SAC_ADDRESS is not set");

const record = JSON.parse(
  readFileSync(join(ROOT, "packages/contracts/deployments/testnet.json"), "utf8"),
) as {
  status: string;
  contract_id: string;
  usdc_sac_address: string;
  roles: {
    admin: string;
    admin_signers: string[];
    capital_provider: string;
    pause_guardian: string;
    risk_challenger: string;
    oracle_signers: string[];
  };
};
if (record.status !== "deployed") fail("deployment record is not marked deployed");
check("contract id", contractId, record.contract_id);
check("usdc sac", usdcSac, record.usdc_sac_address);

const client = new CoverPoolClient({
  network: "testnet",
  rpcUrl: RPC_URL,
  networkPassphrase: "Test SDF Network ; September 2015",
  coverPoolContractId: contractId,
  usdcSacAddress: usdcSac,
});

const state = await client.getPoolState();
check("admin", state.config.admin, record.roles.admin);
check("capital provider", state.config.capitalProvider, record.roles.capital_provider);
check("pause guardian", state.config.pauseGuardian, record.roles.pause_guardian);
check("risk challenger", state.config.riskChallenger, record.roles.risk_challenger);
check("usdc token", state.config.usdc, record.usdc_sac_address);
check("oracle threshold", state.config.oracleThreshold, 2);
check(
  "oracle signers",
  [...state.config.oracleSigners].sort().join(","),
  [...record.roles.oracle_signers].sort().join(","),
);
const horizon = new Horizon.Server(HORIZON_URL);
const adminAccount = await horizon.loadAccount(record.roles.admin);
const adminSigners = adminAccount.signers.filter((signer) => signer.weight > 0);
const expectedAdminSigners = record.roles.admin_signers ?? [record.roles.admin];
check(
  "admin signers",
  adminSigners.map((signer) => signer.key).sort().join(","),
  [...expectedAdminSigners].sort().join(","),
);
check(
  "admin signer weight",
  adminSigners.reduce((sum, signer) => sum + signer.weight, 0),
  expectedAdminSigners.length,
);
if (expectedAdminSigners.length > 1) {
  if (
    adminAccount.thresholds.med_threshold < 2 ||
    adminAccount.thresholds.low_threshold < 2 ||
    adminAccount.thresholds.high_threshold < 2
  ) {
    fail("admin thresholds must require two signatures");
  }
  console.log(
    `smoke: ok: admin thresholds = low ${adminAccount.thresholds.low_threshold} / med ${adminAccount.thresholds.med_threshold} / high ${adminAccount.thresholds.high_threshold}`,
  );
} else {
  console.log("smoke: ok: single-key Testnet demo admin");
}
if (state.nextBatchId < 1n) fail("next batch id must be at least 1");
console.log(`smoke: ok: next batch id = ${state.nextBatchId}`);
console.log(`smoke: ok: reserved liability = ${state.reservedLiability} stroops`);
console.log(`smoke: ok: pool balance = ${state.poolBalance} stroops`);
console.log(`smoke: ok: usdc frozen = ${state.usdcFrozen}`);
console.log("smoke: PASS: live pool config matches the deployment record");
