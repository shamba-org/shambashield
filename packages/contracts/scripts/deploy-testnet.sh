#!/usr/bin/env bash
# Deploy CoverPool to Stellar Testnet and store the deployment record.
#
# Flow: guard -> validate -> build -> deploy -> initialize -> record.
# This script only ever targets Testnet. It refuses to run when the
# environment points at Mainnet.
#
# Deploy and initialize are separate transactions. If initialize fails,
# rerun with SKIP_DEPLOY_CONTRACT_ID so the deployed contract is recovered
# instead of redeployed. Making them one transaction needs a contract
# constructor and a rebuilt, retested Wasm; see docs/pilot/launch-gates.md.
#
# Required environment variables:
#   TESTNET_DEPLOY_SOURCE      Stellar identity that deploys the contract (pays fees).
#   TESTNET_ADMIN_SOURCE       Stellar identity holding the admin key (signs initialize).
#   TESTNET_ADMIN_ADDRESS      Admin G-address the identity must resolve to.
#   TESTNET_CAPITAL_PROVIDER   Capital provider G-address.
#   TESTNET_PAUSE_GUARDIAN     Pause guardian G-address.
#   TESTNET_RISK_CHALLENGER    Risk challenger G-address.
#   TESTNET_USDC_SAC           USDC Stellar Asset Contract C-address on Testnet.
#   TESTNET_ORACLE_SIGNER_1/2/3 Oracle Ed25519 public keys as 64-char hex.
#
# Optional:
#   TESTNET_CHALLENGE_WINDOW_SECS Challenge window in seconds (default 172800).
#                              Phase 0 proof deployments use a short window so
#                              the full flow completes in one session. Mainnet
#                              must use the policy value, not the proof value.
#   STELLAR_RPC_URL            Testnet RPC endpoint (default: SDF public Testnet RPC).
#   SKIP_DEPLOY_CONTRACT_ID    Reuse an already-deployed contract and only run
#                              initialize (recovery when a previous run failed after deploy).
#   DEPLOY_OVERWRITE=1         Allow overwriting a record whose status is "deployed".
#
# Notes:
#   - The pilot admin is a 2-of-3 multisig. This script expects
#     TESTNET_ADMIN_SOURCE to hold the admin key, which fits a plain test
#     address for the Testnet proof. Multisig signing needs a different flow.
#   - No secret ever leaves the Stellar identity store. This script only
#     handles identity names, public addresses, and public keys.
set -euo pipefail

TESTNET_PASSPHRASE="Test SDF Network ; September 2015"
TESTNET_RPC_DEFAULT="https://soroban-testnet.stellar.org"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RECORD="$ROOT/deployments/testnet.json"
WASM="$ROOT/target/wasm32v1-none/release/cover_pool.wasm"

fail() { echo "error: $*" >&2; exit 1; }

# --- Safety guards: Testnet only -------------------------------------------
if [ -n "${STELLAR_NETWORK:-}" ] && [ "$STELLAR_NETWORK" != "testnet" ]; then
  fail "STELLAR_NETWORK must be testnet (got: $STELLAR_NETWORK)"
fi
if [ -n "${STELLAR_NETWORK_PASSPHRASE:-}" ] && [ "$STELLAR_NETWORK_PASSPHRASE" != "$TESTNET_PASSPHRASE" ]; then
  fail "STELLAR_NETWORK_PASSPHRASE must be the Testnet passphrase"
fi
CHALLENGE_WINDOW_SECS="${TESTNET_CHALLENGE_WINDOW_SECS:-172800}"
case "$CHALLENGE_WINDOW_SECS" in
  *[!0-9]*) fail "TESTNET_CHALLENGE_WINDOW_SECS must be a positive integer" ;;
esac
[ "$CHALLENGE_WINDOW_SECS" -ge 60 ] || fail "challenge window must be at least 60 seconds"
RPC_URL="${STELLAR_RPC_URL:-$TESTNET_RPC_DEFAULT}"
case "$RPC_URL" in
  *mainnet*) fail "refusing RPC URL that mentions mainnet: $RPC_URL" ;;
esac

# --- Required inputs --------------------------------------------------------
missing=0
for var in TESTNET_DEPLOY_SOURCE TESTNET_ADMIN_SOURCE TESTNET_ADMIN_ADDRESS \
    TESTNET_CAPITAL_PROVIDER TESTNET_PAUSE_GUARDIAN TESTNET_RISK_CHALLENGER \
    TESTNET_USDC_SAC TESTNET_ORACLE_SIGNER_1 TESTNET_ORACLE_SIGNER_2 TESTNET_ORACLE_SIGNER_3; do
  if [ -z "${!var:-}" ]; then
    echo "error: $var is not set" >&2
    missing=1
  fi
done
[ "$missing" -eq 0 ] || fail "set the variables above and retry (see script header)"

is_g_address() { printf '%s' "$1" | grep -qE '^G[A-Z2-7]{55}$'; }
is_c_address() { printf '%s' "$1" | grep -qE '^C[A-Z2-7]{55}$'; }
is_hex64() { printf '%s' "$1" | grep -qE '^[0-9a-fA-F]{64}$'; }

for var in TESTNET_ADMIN_ADDRESS TESTNET_CAPITAL_PROVIDER TESTNET_PAUSE_GUARDIAN TESTNET_RISK_CHALLENGER; do
  is_g_address "${!var}" || fail "$var must be a G-address (got: ${!var})"
done
is_c_address "$TESTNET_USDC_SAC" || fail "TESTNET_USDC_SAC must be a C-address (got: $TESTNET_USDC_SAC)"
for var in TESTNET_ORACLE_SIGNER_1 TESTNET_ORACLE_SIGNER_2 TESTNET_ORACLE_SIGNER_3; do
  is_hex64 "${!var}" || fail "$var must be 64-char hex (got: ${!var})"
done
[ "$TESTNET_ORACLE_SIGNER_1" != "$TESTNET_ORACLE_SIGNER_2" ] \
  && [ "$TESTNET_ORACLE_SIGNER_1" != "$TESTNET_ORACLE_SIGNER_3" ] \
  && [ "$TESTNET_ORACLE_SIGNER_2" != "$TESTNET_ORACLE_SIGNER_3" ] \
  || fail "oracle signers must be three distinct keys"

DEPLOY_ADDRESS="$(stellar keys address "$TESTNET_DEPLOY_SOURCE" 2>/dev/null)" \
  || fail "unknown deploy identity: $TESTNET_DEPLOY_SOURCE (see: stellar keys ls)"
ADMIN_IDENTITY_ADDRESS="$(stellar keys address "$TESTNET_ADMIN_SOURCE" 2>/dev/null)" \
  || fail "unknown admin identity: $TESTNET_ADMIN_SOURCE (see: stellar keys ls)"
[ "$ADMIN_IDENTITY_ADDRESS" = "$TESTNET_ADMIN_ADDRESS" ] \
  || fail "admin identity $TESTNET_ADMIN_SOURCE resolves to $ADMIN_IDENTITY_ADDRESS, not TESTNET_ADMIN_ADDRESS ($TESTNET_ADMIN_ADDRESS)"

# --- Deployment record ------------------------------------------------------
record_status="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("status",""))' "$RECORD" 2>/dev/null)" \
  || fail "cannot parse $RECORD"
if [ "$record_status" = "deployed" ] && [ "${DEPLOY_OVERWRITE:-}" != "1" ]; then
  fail "$RECORD already has status deployed; set DEPLOY_OVERWRITE=1 to replace it"
fi

# --- Build ------------------------------------------------------------------
bash "$ROOT/scripts/build.sh"

WASM_SHA="$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$WASM")"
SDK_VERSION="$(python3 - "$ROOT/Cargo.lock" <<'EOF'
import re, sys
try:
    text = open(sys.argv[1]).read()
except OSError:
    print("30.0.0")
else:
    m = re.search(r'name = "soroban-sdk"\nversion = "([^"]+)"', text)
    print(m.group(1) if m else "30.0.0")
EOF
)"
CLI_VERSION="$(stellar --version | head -n 1 | awk '{print $2}')"

echo "Deploying from $DEPLOY_ADDRESS with stellar $CLI_VERSION ..."
TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

# --- Deploy -----------------------------------------------------------------
if [ -n "${SKIP_DEPLOY_CONTRACT_ID:-}" ]; then
  CONTRACT_ID="$SKIP_DEPLOY_CONTRACT_ID"
  is_c_address "$CONTRACT_ID" || fail "SKIP_DEPLOY_CONTRACT_ID is not a contract address"
  DEPLOY_TX_HASH=""
  echo "Skipping deploy; reusing contract $CONTRACT_ID"
else
  stellar contract deploy \
    --wasm "$WASM" \
    --source-account "$TESTNET_DEPLOY_SOURCE" \
    --network testnet \
    --network-passphrase "$TESTNET_PASSPHRASE" \
    --rpc-url "$RPC_URL" \
    -q >"$TMPDIR/deploy.out" 2>"$TMPDIR/deploy.err" \
    || { cat "$TMPDIR/deploy.err" >&2; fail "stellar contract deploy failed"; }
  CONTRACT_ID="$(tail -n 1 "$TMPDIR/deploy.out" | tr -d '[:space:]')"
  is_c_address "$CONTRACT_ID" || {
    cat "$TMPDIR/deploy.out" "$TMPDIR/deploy.err" >&2
    fail "could not parse contract ID from deploy output"
  }
  DEPLOY_TX_HASH="$(grep -hoE '[0-9a-f]{64}' "$TMPDIR/deploy.out" "$TMPDIR/deploy.err" 2>/dev/null | head -n 1 || true)"
  echo "Deployed contract $CONTRACT_ID"
fi

# --- Initialize ---------------------------------------------------------------
CONFIG_JSON="$(CHALLENGE_WINDOW_SECS="$CHALLENGE_WINDOW_SECS" \
  TESTNET_ADMIN_ADDRESS="$TESTNET_ADMIN_ADDRESS" \
  TESTNET_CAPITAL_PROVIDER="$TESTNET_CAPITAL_PROVIDER" \
  TESTNET_PAUSE_GUARDIAN="$TESTNET_PAUSE_GUARDIAN" \
  TESTNET_RISK_CHALLENGER="$TESTNET_RISK_CHALLENGER" \
  TESTNET_USDC_SAC="$TESTNET_USDC_SAC" \
  TESTNET_ORACLE_SIGNER_1="$TESTNET_ORACLE_SIGNER_1" \
  TESTNET_ORACLE_SIGNER_2="$TESTNET_ORACLE_SIGNER_2" \
  TESTNET_ORACLE_SIGNER_3="$TESTNET_ORACLE_SIGNER_3" \
  python3 - <<'EOF'
import json, os
print(json.dumps({
    "admin": os.environ["TESTNET_ADMIN_ADDRESS"],
    "capital_provider": os.environ["TESTNET_CAPITAL_PROVIDER"],
    "pause_guardian": os.environ["TESTNET_PAUSE_GUARDIAN"],
    "risk_challenger": os.environ["TESTNET_RISK_CHALLENGER"],
    "usdc": os.environ["TESTNET_USDC_SAC"],
    "oracle_signers": [
        os.environ["TESTNET_ORACLE_SIGNER_1"].lower(),
        os.environ["TESTNET_ORACLE_SIGNER_2"].lower(),
        os.environ["TESTNET_ORACLE_SIGNER_3"].lower(),
    ],
    "oracle_threshold": 2,
    "challenge_window_secs": int(os.environ["CHALLENGE_WINDOW_SECS"]),
    "manual_grace_secs": 604800,
    "enrollment_paused": False,
    "open_proposals": 0,
}))
EOF
)"

stellar contract invoke \
  --contract-id "$CONTRACT_ID" \
  --source-account "$TESTNET_ADMIN_SOURCE" \
  --network testnet \
  --network-passphrase "$TESTNET_PASSPHRASE" \
  --rpc-url "$RPC_URL" \
  --send=yes \
  -- initialize --config "$CONFIG_JSON" >"$TMPDIR/init.out" 2>"$TMPDIR/init.err" \
  || {
    cat "$TMPDIR/init.err" >&2
    fail "initialize failed (contract $CONTRACT_ID is deployed but not initialized; rerun with SKIP_DEPLOY_CONTRACT_ID=$CONTRACT_ID)"
  }
INIT_TX_HASH="$(grep -hoE '[0-9a-f]{64}' "$TMPDIR/init.out" "$TMPDIR/init.err" 2>/dev/null | head -n 1 || true)"
echo "Initialized contract $CONTRACT_ID"

# --- Record -------------------------------------------------------------------
DEPLOYED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
RECORD_PATH="$RECORD" CONTRACT_ID="$CONTRACT_ID" WASM_SHA="$WASM_SHA" \
  USDC_SAC="$TESTNET_USDC_SAC" DEPLOY_TX_HASH="$DEPLOY_TX_HASH" INIT_TX_HASH="$INIT_TX_HASH" \
  DEPLOYED_AT="$DEPLOYED_AT" CLI_VERSION="$CLI_VERSION" SDK_VERSION="$SDK_VERSION" \
  CHALLENGE_WINDOW_SECS="$CHALLENGE_WINDOW_SECS" \
  python3 - <<'EOF'
import json, os
path = os.environ["RECORD_PATH"]
with open(path) as f:
    record = json.load(f)
record["status"] = "deployed"
record["contract_id"] = os.environ["CONTRACT_ID"]
record["wasm_hash"] = os.environ["WASM_SHA"]
record["usdc_sac_address"] = os.environ["USDC_SAC"]
record["challenge_window_secs"] = int(os.environ["CHALLENGE_WINDOW_SECS"])
record["deploy_tx_hash"] = os.environ["DEPLOY_TX_HASH"] or None
record["deployed_at"] = os.environ["DEPLOYED_AT"]
record["stellar_cli_version"] = os.environ["CLI_VERSION"]
record["soroban_sdk_version"] = os.environ["SDK_VERSION"]
init_tx = os.environ["INIT_TX_HASH"] or "not reported by CLI"
record["notes"] = (
    "Testnet proof deployment. Initialize tx: %s. "
    "No independent audit yet; test funds only." % init_tx
)
with open(path, "w") as f:
    json.dump(record, f, indent=2)
    f.write("\n")
EOF

echo ""
echo "Contract ID:  $CONTRACT_ID"
echo "Wasm SHA-256: $WASM_SHA"
echo "Deploy tx:    ${DEPLOY_TX_HASH:-not reported by CLI; look it up from the deploy account on the explorer}"
echo "Init tx:      ${INIT_TX_HASH:-not reported by CLI}"
echo "Record:       $RECORD"
echo "Explorer:     https://stellar.expert/explorer/testnet/contract/$CONTRACT_ID"
echo ""
echo "Next steps:"
echo "  1. Set COVER_POOL_CONTRACT_ID=$CONTRACT_ID in .env"
echo "  2. Run the Testnet smoke check (scripts/smoke-testnet.ts)"
echo "  3. Fund the pool with test USDC before creating batches"
