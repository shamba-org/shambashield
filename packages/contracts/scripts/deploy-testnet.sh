#!/usr/bin/env bash
# Testnet deployment script placeholder.
#
# Status: scaffold stub. The contract is not implemented or audited yet.
# This script must never use Mainnet keys or deploy to Mainnet.
set -euo pipefail

echo "deploy-testnet is not implemented yet. Finish CoverPool, pass tests, and audit first." >&2
exit 1

# Intended flow (not active yet):
# 1. stellar contract build
# 2. stellar contract deploy --network testnet --source <testnet-identity>
# 3. Call initialize with Testnet multisig, three oracle signers, and Testnet USDC SAC.
# 4. Write contract ID, Wasm hash, and deploy transaction hash to deployments/testnet.json.
# 5. Run scripts/smoke-testnet.ts.
