#!/usr/bin/env bash
# Deploy CoverPool to Stellar Testnet and store the deployment record.
#
# Flow: guard -> validate roles -> verify admin multisig -> build ->
#       atomic deploy + constructor initialize -> record.
# This script only ever targets Testnet. It refuses to run when the
# environment points at Mainnet.
#
# Deploy and initialize are ONE transaction: the contract's __constructor
# validates and stores the config during deployment. If the transaction
# fails, no partial contract exists and the deployment can be retried.
#
# Required environment variables:
#   TESTNET_DEPLOY_SOURCE           Stellar identity that pays deploy fees; must
#                                   be one of the two signing identities below.
#   TESTNET_ADMIN_ADDRESS           Admin multisig G-address.
#   TESTNET_ADMIN_SIGNER_1/2/3      Three distinct admin signer G-addresses.
#   TESTNET_ADMIN_SIGNER_1_SOURCE   Stellar identity for signer 1.
#   TESTNET_ADMIN_SIGNER_2_SOURCE   Stellar identity for signer 2.
#   TESTNET_CAPITAL_PROVIDER        Capital provider G-address.
#   TESTNET_PAUSE_GUARDIAN          Pause guardian G-address.
#   TESTNET_RISK_CHALLENGER         Risk challenger G-address.
#   TESTNET_USDC_SAC                USDC Stellar Asset Contract C-address on Testnet.
#   TESTNET_ORACLE_SIGNER_1/2/3     Oracle Ed25519 public keys as 64-char hex.
#
# Optional:
#   TESTNET_CHALLENGE_WINDOW_SECS Challenge window in seconds (default 172800).
#                              Phase 0 proof deployments use a short window so
#                              the full flow completes in one session. Mainnet
#                              must use the policy value, not the proof value.
#   STELLAR_RPC_URL            Testnet RPC endpoint (default: SDF public Testnet RPC).
#   STELLAR_HORIZON_URL        Testnet Horizon endpoint (default: SDF public Testnet Horizon).
#   DEPLOY_OVERWRITE=1         Allow overwriting a record whose status is "deployed".
#
# Notes:
#   - Admin, capital provider, pause guardian, and risk challenger must be
#     four distinct G-addresses.
#   - The admin account must be a 2-of-3 multisig on Testnet Horizon with
#     exactly the three listed signers, each weight 1, and thresholds >= 2.
#   - The two signer identities provide the admin auth entry for the
#     constructor; no secret ever leaves the Stellar identity store.
set -euo pipefail

TESTNET_PASSPHRASE="Test SDF Network ; September 2015"
TESTNET_RPC_DEFAULT="https://soroban-testnet.stellar.org"
TESTNET_HORIZON_DEFAULT="https://horizon-testnet.stellar.org"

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
if [ -n "${SKIP_DEPLOY_CONTRACT_ID:-}" ]; then
  fail "SKIP_DEPLOY_CONTRACT_ID is no longer supported: deploy and initialize are one atomic constructor transaction; rerun the deployment"
fi
CHALLENGE_WINDOW_SECS="${TESTNET_CHALLENGE_WINDOW_SECS:-172800}"
case "$CHALLENGE_WINDOW_SECS" in
  *[!0-9]*) fail "TESTNET_CHALLENGE_WINDOW_SECS must be a positive integer" ;;
esac
[ "$CHALLENGE_WINDOW_SECS" -ge 60 ] || fail "challenge window must be at least 60 seconds"
RPC_URL="${STELLAR_RPC_URL:-$TESTNET_RPC_DEFAULT}"
HORIZON_URL="${STELLAR_HORIZON_URL:-$TESTNET_HORIZON_DEFAULT}"
case "$RPC_URL" in
  *mainnet*) fail "refusing RPC URL that mentions mainnet: $RPC_URL" ;;
esac
case "$HORIZON_URL" in
  *mainnet*) fail "refusing Horizon URL that mentions mainnet: $HORIZON_URL" ;;
esac

# --- Required inputs --------------------------------------------------------
missing=0
for var in TESTNET_DEPLOY_SOURCE TESTNET_ADMIN_ADDRESS \
    TESTNET_ADMIN_SIGNER_1 TESTNET_ADMIN_SIGNER_2 TESTNET_ADMIN_SIGNER_3 \
    TESTNET_ADMIN_SIGNER_1_SOURCE TESTNET_ADMIN_SIGNER_2_SOURCE \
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

for var in TESTNET_ADMIN_ADDRESS TESTNET_ADMIN_SIGNER_1 TESTNET_ADMIN_SIGNER_2 \
    TESTNET_ADMIN_SIGNER_3 TESTNET_CAPITAL_PROVIDER TESTNET_PAUSE_GUARDIAN \
    TESTNET_RISK_CHALLENGER; do
  is_g_address "${!var}" || fail "$var must be a G-address (got: ${!var})"
done
is_c_address "$TESTNET_USDC_SAC" || fail "TESTNET_USDC_SAC must be a C-address (got: $TESTNET_USDC_SAC)"
for var in TESTNET_ORACLE_SIGNER_1 TESTNET_ORACLE_SIGNER_2 TESTNET_ORACLE_SIGNER_3; do
  is_hex64 "${!var}" || fail "$var must be 64-char hex (got: ${!var})"
done

# --- Split roles: admin, capital, pause, risk must be distinct -------------
ADMIN="$TESTNET_ADMIN_ADDRESS"
CAPITAL="$TESTNET_CAPITAL_PROVIDER"
PAUSE="$TESTNET_PAUSE_GUARDIAN"
RISK="$TESTNET_RISK_CHALLENGER"
python3 - "$ADMIN" "$CAPITAL" "$PAUSE" "$RISK" <<'EOF' \
  || fail "admin, capital provider, pause guardian, and risk challenger must be four distinct addresses"
import sys
roles = sys.argv[1:]
if len(set(roles)) != len(roles):
    raise SystemExit(1)
EOF

[ "$TESTNET_ADMIN_SIGNER_1" != "$TESTNET_ADMIN_SIGNER_2" ] \
  && [ "$TESTNET_ADMIN_SIGNER_1" != "$TESTNET_ADMIN_SIGNER_3" ] \
  && [ "$TESTNET_ADMIN_SIGNER_2" != "$TESTNET_ADMIN_SIGNER_3" ] \
  || fail "admin signers must be three distinct keys"
[ "$TESTNET_ORACLE_SIGNER_1" != "$TESTNET_ORACLE_SIGNER_2" ] \
  && [ "$TESTNET_ORACLE_SIGNER_1" != "$TESTNET_ORACLE_SIGNER_3" ] \
  && [ "$TESTNET_ORACLE_SIGNER_2" != "$TESTNET_ORACLE_SIGNER_3" ] \
  || fail "oracle signers must be three distinct keys"

if ! command -v stellar >/dev/null 2>&1; then
  fail "stellar CLI is not on PATH (install Stellar CLI 30.0.1)"
fi
DEPLOY_ADDRESS="$(stellar keys address "$TESTNET_DEPLOY_SOURCE" 2>/dev/null)" \
  || fail "unknown deploy identity: $TESTNET_DEPLOY_SOURCE (see: stellar keys ls)"
SIGNER_1_ADDRESS="$(stellar keys address "$TESTNET_ADMIN_SIGNER_1_SOURCE" 2>/dev/null)" \
  || fail "unknown admin signer identity: $TESTNET_ADMIN_SIGNER_1_SOURCE (see: stellar keys ls)"
SIGNER_2_ADDRESS="$(stellar keys address "$TESTNET_ADMIN_SIGNER_2_SOURCE" 2>/dev/null)" \
  || fail "unknown admin signer identity: $TESTNET_ADMIN_SIGNER_2_SOURCE (see: stellar keys ls)"
[ "$SIGNER_1_ADDRESS" != "$SIGNER_2_ADDRESS" ] \
  || fail "the two admin signing identities must be different signers"
for signer_address in "$SIGNER_1_ADDRESS" "$SIGNER_2_ADDRESS"; do
  case " $TESTNET_ADMIN_SIGNER_1 $TESTNET_ADMIN_SIGNER_2 $TESTNET_ADMIN_SIGNER_3 " in
    *" $signer_address "*) ;;
    *) fail "admin signing identity $signer_address is not one of TESTNET_ADMIN_SIGNER_1/2/3" ;;
  esac
done
if [ "$DEPLOY_ADDRESS" = "$SIGNER_1_ADDRESS" ]; then
  EXTRA_SIGNER_SOURCE="$TESTNET_ADMIN_SIGNER_2_SOURCE"
elif [ "$DEPLOY_ADDRESS" = "$SIGNER_2_ADDRESS" ]; then
  EXTRA_SIGNER_SOURCE="$TESTNET_ADMIN_SIGNER_1_SOURCE"
else
  fail "TESTNET_DEPLOY_SOURCE must be one of the two admin signer identities so its transaction signature and --sign-with-key provide the 2-of-3 admin auth"
fi

# --- Verify the admin account is a 2-of-3 multisig on Testnet ---------------
ACCOUNT_JSON="$(curl -fsS --max-time 20 "$HORIZON_URL/accounts/$ADMIN")" \
  || fail "could not load admin account $ADMIN from $HORIZON_URL"
ACCOUNT_JSON="$ACCOUNT_JSON" python3 - \
  "$TESTNET_ADMIN_SIGNER_1" "$TESTNET_ADMIN_SIGNER_2" "$TESTNET_ADMIN_SIGNER_3" <<'EOF' \
  || fail "admin account $ADMIN is not a 2-of-3 multisig with TESTNET_ADMIN_SIGNER_1/2/3; configure custody signers before deploying"
import json, os, sys
account = json.loads(os.environ["ACCOUNT_JSON"])
expected = set(sys.argv[1:])
signers = {
    item["key"]: int(item.get("weight", 0))
    for item in account.get("signers", [])
    if int(item.get("weight", 0)) > 0
}
if set(signers) != expected:
    raise SystemExit(1)
if any(weight != 1 for weight in signers.values()):
    raise SystemExit(1)
if sum(signers.values()) != 3:
    raise SystemExit(1)
thresholds = account.get("thresholds", {})
if min(
    int(thresholds.get("low_threshold", 0)),
    int(thresholds.get("med_threshold", 0)),
    int(thresholds.get("high_threshold", 0)),
) < 2:
    raise SystemExit(1)
EOF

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

CONFIG_JSON="$(CHALLENGE_WINDOW_SECS="$CHALLENGE_WINDOW_SECS" \
  TESTNET_ADMIN_ADDRESS="$ADMIN" \
  TESTNET_CAPITAL_PROVIDER="$CAPITAL" \
  TESTNET_PAUSE_GUARDIAN="$PAUSE" \
  TESTNET_RISK_CHALLENGER="$RISK" \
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

echo "Deploying atomically from $DEPLOY_ADDRESS with stellar $CLI_VERSION ..."
TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

# --- Atomic deploy + constructor initialize ---------------------------------
# The constructor receives the full config and requires the admin multisig
# auth entry. The deploy source signs as one admin signer and --sign-with-key
# adds the second distinct admin signer signature.
stellar contract deploy \
  --wasm "$WASM" \
  --source-account "$TESTNET_DEPLOY_SOURCE" \
  --sign-with-key "$EXTRA_SIGNER_SOURCE" \
  --auto-sign \
  --network testnet \
  --network-passphrase "$TESTNET_PASSPHRASE" \
  --rpc-url "$RPC_URL" \
  -q -- --config "$CONFIG_JSON" >"$TMPDIR/deploy.out" 2>"$TMPDIR/deploy.err" \
  || {
    cat "$TMPDIR/deploy.err" >&2
    fail "atomic deploy + constructor initialize failed; no partial contract exists, safe to retry"
  }
CONTRACT_ID="$(tail -n 1 "$TMPDIR/deploy.out" | tr -d '[:space:]')"
is_c_address "$CONTRACT_ID" || {
  cat "$TMPDIR/deploy.out" "$TMPDIR/deploy.err" >&2
  fail "could not parse contract ID from deploy output"
}
DEPLOY_TX_HASH="$(grep -hoE '[0-9a-f]{64}' "$TMPDIR/deploy.out" "$TMPDIR/deploy.err" 2>/dev/null | head -n 1 || true)"
echo "Deployed and initialized contract $CONTRACT_ID in one transaction"

# --- Record -------------------------------------------------------------------
DEPLOYED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
RECORD_PATH="$RECORD" CONTRACT_ID="$CONTRACT_ID" WASM_SHA="$WASM_SHA" \
  USDC_SAC="$TESTNET_USDC_SAC" DEPLOY_TX_HASH="$DEPLOY_TX_HASH" \
  ADMIN="$ADMIN" CAPITAL="$CAPITAL" PAUSE="$PAUSE" RISK="$RISK" \
  ADMIN_SIGNER_1="$TESTNET_ADMIN_SIGNER_1" \
  ADMIN_SIGNER_2="$TESTNET_ADMIN_SIGNER_2" \
  ADMIN_SIGNER_3="$TESTNET_ADMIN_SIGNER_3" \
  ORACLE_SIGNER_1="$TESTNET_ORACLE_SIGNER_1" \
  ORACLE_SIGNER_2="$TESTNET_ORACLE_SIGNER_2" \
  ORACLE_SIGNER_3="$TESTNET_ORACLE_SIGNER_3" \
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
record["atomic_deploy_init"] = True
record["deployed_at"] = os.environ["DEPLOYED_AT"]
record["stellar_cli_version"] = os.environ["CLI_VERSION"]
record["soroban_sdk_version"] = os.environ["SDK_VERSION"]
roles = record.setdefault("roles", {})
roles["admin"] = os.environ["ADMIN"]
roles["admin_signers"] = sorted([
    os.environ["ADMIN_SIGNER_1"],
    os.environ["ADMIN_SIGNER_2"],
    os.environ["ADMIN_SIGNER_3"],
])
roles["admin_multisig"] = True
roles["capital_provider"] = os.environ["CAPITAL"]
roles["pause_guardian"] = os.environ["PAUSE"]
roles["risk_challenger"] = os.environ["RISK"]
roles["oracle_signers"] = [
    os.environ["ORACLE_SIGNER_1"].lower(),
    os.environ["ORACLE_SIGNER_2"].lower(),
    os.environ["ORACLE_SIGNER_3"].lower(),
]
init_tx = os.environ["DEPLOY_TX_HASH"] or "not reported by CLI"
record["notes"] = (
    "Testnet deployment. Deploy and initialize are one atomic constructor transaction: %s. "
    "Admin is a 2-of-3 multisig; capital provider, pause guardian, and risk challenger "
    "are distinct addresses. No independent audit yet; test funds only." % init_tx
)
with open(path, "w") as f:
    json.dump(record, f, indent=2)
    f.write("\n")
EOF

echo ""
echo "Contract ID:  $CONTRACT_ID"
echo "Wasm SHA-256: $WASM_SHA"
echo "Deploy tx:    ${DEPLOY_TX_HASH:-not reported by CLI; look it up from the deploy account on the explorer}"
echo "Init tx:      same as deploy tx (atomic constructor)"
echo "Record:       $RECORD"
echo "Explorer:     https://stellar.expert/explorer/testnet/contract/$CONTRACT_ID"
echo ""
echo "Next steps:"
echo "  1. Set COVER_POOL_CONTRACT_ID=$CONTRACT_ID in .env"
echo "  2. Run the Testnet smoke check (scripts/smoke-testnet.ts)"
echo "  3. Fund the pool with test USDC before creating batches"
