#!/usr/bin/env tsx
/**
 * Read-only Testnet smoke check for RPC, contract ID, and USDC issuer.
 *
 * Status: scaffold. No contract is deployed yet, so this script stops early.
 * Never put deploy keys or mainnet keys in this script.
 */
const contractId = process.env["COVER_POOL_CONTRACT_ID"]?.trim();

if (!contractId) {
  console.error("COVER_POOL_CONTRACT_ID is not set. Deploy the contract to Testnet first.");
  process.exit(1);
}

console.error("smoke-testnet is not implemented yet.");
process.exit(1);
