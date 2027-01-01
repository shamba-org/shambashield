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

# Validate the env file without printing secret values. This catches missing
# settings before Docker starts, including the public ingress hostname.
ENV_FILE="$ENV_FILE" python3 - <<'PY'
import json
import os
import re
import sys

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
    print("error: missing required worker values: " + ", ".join(missing), file=sys.stderr)
    raise SystemExit(1)

host = values["WORKER_PUBLIC_HOST"].strip()
if (
    not re.fullmatch(r"[A-Za-z0-9.-]+", host)
    or host.endswith(".example.org")
    or host in {"localhost", "127.0.0.1"}
):
    print("error: WORKER_PUBLIC_HOST must be the public DNS hostname for the HTTPS webhook", file=sys.stderr)
    raise SystemExit(1)

network = values["STELLAR_NETWORK"].strip()
if network not in {"testnet", "local"}:
    print("error: STELLAR_NETWORK must be testnet or local; the worker refuses Mainnet", file=sys.stderr)
    raise SystemExit(1)
if network == "testnet" and not values["STELLAR_RPC_URL"].startswith("https://"):
    print("error: STELLAR_RPC_URL must use https for Testnet deployment", file=sys.stderr)
    raise SystemExit(1)

for key in ["DATABASE_URL"]:
    if not re.match(r"^postgres(ql)?://", values[key]):
        print(f"error: {key} must be a PostgreSQL connection URL", file=sys.stderr)
        raise SystemExit(1)

ring_raw = values.get("PII_ENCRYPTION_KEYS", "").strip()
single_key = values.get("PII_ENCRYPTION_KEY", "").strip()
if ring_raw:
    try:
        ring = json.loads(ring_raw)
    except json.JSONDecodeError:
        print("error: PII_ENCRYPTION_KEYS must be a JSON object of vN keys", file=sys.stderr)
        raise SystemExit(1)
    if not isinstance(ring, dict) or not ring:
        print("error: PII_ENCRYPTION_KEYS must be a non-empty JSON object", file=sys.stderr)
        raise SystemExit(1)
    for version, key in ring.items():
        if not re.fullmatch(r"v\d+", str(version)) or not isinstance(key, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", key):
            print(f"error: PII_ENCRYPTION_KEYS.{version} must be a 64-hex key under a vN version", file=sys.stderr)
            raise SystemExit(1)
    version = values.get("PII_ENCRYPTION_KEY_VERSION", "").strip()
    if version and version not in ring:
        print("error: PII_ENCRYPTION_KEY_VERSION must name a key in PII_ENCRYPTION_KEYS", file=sys.stderr)
        raise SystemExit(1)
elif not re.fullmatch(r"[0-9a-fA-F]{64}", single_key):
    print("error: set PII_ENCRYPTION_KEYS or a 64-hex PII_ENCRYPTION_KEY", file=sys.stderr)
    raise SystemExit(1)
PY

command -v docker >/dev/null 2>&1 || fail "docker is not installed on this host"
docker compose version >/dev/null 2>&1 || fail "docker compose is not available"

# Compose reads WORKER_PUBLIC_HOST from this env file for Caddy. The worker
# reads the same file; compose keeps its port internal to the bridge network.
compose() {
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

compose config --quiet
compose up -d --build

WORKER_PUBLIC_HOST="$(
  ENV_FILE="$ENV_FILE" python3 - <<'PY'
import os
for raw in open(os.environ["ENV_FILE"]):
    line = raw.strip()
    if line.startswith("WORKER_PUBLIC_HOST="):
        print(line.split("=", 1)[1].strip().strip("'\""))
        break
PY
)"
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
