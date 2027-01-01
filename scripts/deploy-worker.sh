#!/usr/bin/env bash
# Build and start the worker with Caddy HTTPS webhook ingress.
#
# Usage:
#   cp deploy/worker/worker.env.example deploy/worker/worker.env
#   chmod 600 deploy/worker/worker.env
#   # fill worker.env, point DNS at this host, and open ports 80 and 443
#   bash scripts/deploy-worker.sh
#
# Optional:
#   WORKER_ENV_FILE=/path/to/worker.env bash scripts/deploy-worker.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/deploy/worker/compose.yaml"
ENV_FILE="${WORKER_ENV_FILE:-$ROOT/deploy/worker/worker.env}"

fail() { echo "error: $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || fail "missing $ENV_FILE; copy deploy/worker/worker.env.example and fill it"
[ -f "$COMPOSE_FILE" ] || fail "missing $COMPOSE_FILE"
ENV_FILE="$(cd "$(dirname "$ENV_FILE")" && pwd)/$(basename "$ENV_FILE")"
command -v python3 >/dev/null 2>&1 || fail "python3 is not installed on this host"

# Validate the env file without printing secret values. On success, stdout is
# only the public hostname; all errors go to stderr.
WORKER_PUBLIC_HOST="$(
ENV_FILE="$ENV_FILE" python3 - <<'PY'
import json
import os
import re
import sys
from urllib.parse import urlparse

path = os.environ["ENV_FILE"]
values = {}
with open(path) as handle:
    for line_number, raw in enumerate(handle, start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            print(f"error: {path}:{line_number} is not KEY=VALUE", file=sys.stderr)
            raise SystemExit(1)
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] in "'\"" and value[-1] == value[0]:
            value = value[1:-1]
        if not re.fullmatch(r"[A-Z0-9_]+", key):
            print(f"error: {path}:{line_number} has an invalid variable name", file=sys.stderr)
            raise SystemExit(1)
        values[key] = value


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


required = [
    "WORKER_PUBLIC_HOST",
    "DATABASE_URL",
    "STELLAR_NETWORK",
    "STELLAR_RPC_URL",
    "COVER_POOL_CONTRACT_ID",
    "USDC_SAC_ADDRESS",
    "KEEPER_SECRET",
    "ORACLE_SIGNER_1_URL",
    "ORACLE_SIGNER_1_KEY",
    "ORACLE_SIGNER_2_URL",
    "ORACLE_SIGNER_2_KEY",
    "ORACLE_SIGNER_3_URL",
    "ORACLE_SIGNER_3_KEY",
    "ANCHOR_PROVIDER",
    "ANCHOR_BASE_URL",
    "ANCHOR_API_KEY",
    "ANCHOR_WEBHOOK_SECRET",
]
missing = [key for key in required if not values.get(key, "").strip()]
if missing:
    fail("missing required worker values: " + ", ".join(missing))

host = values["WORKER_PUBLIC_HOST"].strip()
fqdn = re.fullmatch(
    r"(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}",
    host,
)
if (
    fqdn is None
    or host.endswith((".example.org", ".example.com"))
    or host.lower() == "localhost"
):
    fail("WORKER_PUBLIC_HOST must be the public DNS hostname for the HTTPS webhook")

network = values["STELLAR_NETWORK"].strip()
if network not in {"testnet", "local"}:
    fail("STELLAR_NETWORK must be testnet or local; the worker refuses Mainnet")
expected_passphrases = {
    "testnet": "Test SDF Network ; September 2015",
    "local": "Standalone Network ; February 2017",
}
passphrase = values.get("STELLAR_NETWORK_PASSPHRASE", "").strip()
if passphrase and passphrase != expected_passphrases[network]:
    fail(f"STELLAR_NETWORK_PASSPHRASE must match STELLAR_NETWORK={network}; Mainnet is not allowed")
rpc = urlparse(values["STELLAR_RPC_URL"].strip())
if rpc.scheme not in {"http", "https"} or not rpc.netloc:
    fail("STELLAR_RPC_URL must be a valid http(s) URL")
if network == "testnet" and rpc.scheme != "https":
    fail("STELLAR_RPC_URL must use https for Testnet deployment")

if not re.match(r"^postgres(ql)?://", values["DATABASE_URL"]):
    fail("DATABASE_URL must be a PostgreSQL connection URL")

for key in ("COVER_POOL_CONTRACT_ID", "USDC_SAC_ADDRESS"):
    if not re.fullmatch(r"C[A-Z2-7]{55}", values[key].strip()):
        fail(f"{key} must be a valid Stellar contract address")

if not re.fullmatch(r"S[A-Z2-7]{55}", values["KEEPER_SECRET"].strip()):
    fail("KEEPER_SECRET must be a valid Stellar secret key")
keeper_address = values.get("KEEPER_ADDRESS", "").strip()
if keeper_address and not re.fullmatch(r"G[A-Z2-7]{55}", keeper_address):
    fail("KEEPER_ADDRESS must be a valid Stellar G-address")

signer_keys = []
for index in range(1, 4):
    signer_url = values[f"ORACLE_SIGNER_{index}_URL"].strip()
    parsed_signer = urlparse(signer_url)
    if parsed_signer.scheme not in {"http", "https"} or not parsed_signer.netloc:
        fail(f"ORACLE_SIGNER_{index}_URL must be a valid http(s) URL")
    signer_key = values[f"ORACLE_SIGNER_{index}_KEY"].strip()
    if not re.fullmatch(r"[0-9a-fA-F]{64}", signer_key):
        fail(f"ORACLE_SIGNER_{index}_KEY must be 64 hex characters")
    signer_keys.append(signer_key.lower())
if len(set(signer_keys)) != 3:
    fail("ORACLE_SIGNER_1_KEY..3 must be three distinct keys")

weather_mode = values.get("WEATHER_MODE", "").strip()
if weather_mode and weather_mode not in {"snapshot", "live"}:
    fail("WEATHER_MODE must be snapshot or live")
timeout_raw = values.get("WEATHER_HTTP_TIMEOUT_MS", "").strip()
if timeout_raw:
    if not timeout_raw.isdigit() or not 1000 <= int(timeout_raw) <= 120000:
        fail("WEATHER_HTTP_TIMEOUT_MS must be an integer from 1000 to 120000")

anchor_provider = values["ANCHOR_PROVIDER"].strip()
if len(anchor_provider) > 64:
    fail("ANCHOR_PROVIDER must be 64 characters or fewer")
anchor_url = urlparse(values["ANCHOR_BASE_URL"].strip())
if anchor_url.scheme not in {"http", "https"} or not anchor_url.hostname:
    fail("ANCHOR_BASE_URL must be a valid http(s) URL")
if anchor_url.username or anchor_url.password:
    fail("ANCHOR_BASE_URL must not include credentials")
loopback_hosts = {"localhost", "127.0.0.1", "::1"}
if anchor_url.scheme != "https" and anchor_url.hostname not in loopback_hosts:
    fail("ANCHOR_BASE_URL must use https unless it is a loopback address")

ring_raw = values.get("PII_ENCRYPTION_KEYS", "").strip()
single_key = values.get("PII_ENCRYPTION_KEY", "").strip()
if ring_raw:
    try:
        ring = json.loads(ring_raw)
    except json.JSONDecodeError:
        fail("PII_ENCRYPTION_KEYS must be a JSON object of vN keys")
    if not isinstance(ring, dict) or not ring:
        fail("PII_ENCRYPTION_KEYS must be a non-empty JSON object")
    for version, key in ring.items():
        if not re.fullmatch(r"v\d+", str(version)) or not isinstance(key, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", key):
            fail(f"PII_ENCRYPTION_KEYS.{version} must be a 64-hex key under a vN version")
    version = values.get("PII_ENCRYPTION_KEY_VERSION", "").strip()
    if version and version not in ring:
        fail("PII_ENCRYPTION_KEY_VERSION must name a key in PII_ENCRYPTION_KEYS")
elif not re.fullmatch(r"[0-9a-fA-F]{64}", single_key):
    fail("set PII_ENCRYPTION_KEYS or a 64-hex PII_ENCRYPTION_KEY")

print(host)
PY
)"

command -v docker >/dev/null 2>&1 || fail "docker is not installed on this host"
docker compose version >/dev/null 2>&1 || fail "docker compose is not available"
command -v curl >/dev/null 2>&1 || fail "curl is not installed on this host"

# Compose reads WORKER_PUBLIC_HOST from this env file for Caddy. The worker
# reads the same file; compose keeps its port internal to the bridge network.
export WORKER_ENV_FILE="$ENV_FILE"
compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

compose config --quiet
compose up -d --build

HEALTH_URL="https://$WORKER_PUBLIC_HOST/health"
WEBHOOK_URL="https://$WORKER_PUBLIC_HOST/webhooks/anchor"

echo "Waiting for $HEALTH_URL ..."
for attempt in $(seq 1 30); do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
    echo "Worker is healthy: $HEALTH_URL"
    echo "Give the anchor partner this webhook URL: $WEBHOOK_URL"
    echo "The partner must also receive ANCHOR_WEBHOOK_SECRET out of band."
    exit 0
  fi
  sleep 2
done

compose ps >&2 || true
fail "health check did not pass at $HEALTH_URL; check DNS, ports 80/443, and: docker compose --env-file $ENV_FILE -f $COMPOSE_FILE logs caddy worker"
