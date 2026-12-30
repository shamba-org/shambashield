#!/usr/bin/env bash
# Testnet deployment script placeholder.
#
# Status: stub. CoverPool is implemented and tested locally, but not audited or
# deployed yet. No Testnet or Mainnet contract ID exists.
# This script must never use Mainnet keys or deploy to Mainnet.
set -euo pipefail

echo "deploy-testnet is not implemented yet. Audit and Testnet deployment setup are pending." >&2
exit 1

# Intended flow (not active yet):
# 1. stellar contract build
# 2. stellar contract deploy --network testnet --source <testnet-identity>
# 3. Call initialize with Testnet multisig, three oracle signers, and Testnet USDC SAC.
# 4. Write contract ID, Wasm hash, and deploy transaction hash to deployments/testnet.json.
# 5. Run scripts/smoke-testnet.ts.
