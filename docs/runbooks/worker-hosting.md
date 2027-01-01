# Worker hosting and public webhook ingress

**Status:** Runbook and container image are ready. A hosting provider is not chosen and no worker is deployed yet. Use Stellar local or Testnet only. The worker refuses Mainnet.

The worker runs `pg-boss` and the scheduled jobs in one long-lived process. It also serves one small HTTP listener:

| Path | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Process health. Returns `{ status: "ok", service: "worker", network, anchorConfigured }` |
| `/webhooks/anchor` | `POST` | Signed anchor cash-out status webhooks. Returns 503 until all four `ANCHOR_*` values are set |

The listener starts even when anchor settings are blank. `GET /health` works immediately; the webhook route returns 503 until the anchor partner is configured.

## Build the container

The repository root contains `Dockerfile.worker` and `.dockerignore`. The image excludes `.env`, keys, local snapshots, and build output.

```bash
docker build -f Dockerfile.worker -t shambashield-worker:testnet .
```

The image defaults to `WORKER_HTTP_HOST=0.0.0.0` and port `3002`, and declares a health check against `/health`.

## Required configuration

Set these in the hosting provider's secret or environment settings. Do not commit values or put them in the image.

- `DATABASE_URL`: the same PostgreSQL database as the API. Apply all migrations before starting the worker.
- `STELLAR_NETWORK=testnet` and `STELLAR_RPC_URL`: Testnet RPC.
- `COVER_POOL_CONTRACT_ID` and `USDC_SAC_ADDRESS`: the deployed Testnet addresses.
- `KEEPER_SECRET` and the three `ORACLE_SIGNER_n_URL` / `ORACLE_SIGNER_n_KEY` pairs when those jobs should run.
- `ANCHOR_PROVIDER`, `ANCHOR_BASE_URL`, `ANCHOR_API_KEY`, `ANCHOR_WEBHOOK_SECRET` together, or leave all four blank.
- `WEATHER_MODE=live` to fetch ClimateSERV CHIRPS and NASA POWER directly. `snapshot` remains the default for local proof runs.
- `WEATHER_SNAPSHOT_DIR=/app/snapshots/weather`: mount a persistent volume here. Live mode archives each exact provider response under `raw/<source>/<grid>/<start>_<end>.json` and records its SHA-256 in PostgreSQL.
- `WORKER_HTTP_HOST=0.0.0.0` inside the container so the platform proxy can reach `/health` and `/webhooks/anchor`.
- `WORKER_HTTP_PORT=3002` unless the platform requires another port.

Live weather requires the CHIRPS and NASA POWER licenses and latency to be accepted under [docs/pilot/data-license.md](../pilot/data-license.md). Missing or partial provider data fails the evaluation; it never fills zero.

## Public HTTPS ingress

The partner must receive an HTTPS URL. Do not expose plain HTTP on a public host.

1. Put a TLS-terminating reverse proxy or load balancer in front of the container. Terminate HTTPS on port 443 and forward to the worker on port 3002.
2. Expose only the webhook path to the partner. A health probe can be allowed for the platform or operations. Do not expose PostgreSQL or `pg-boss`.
3. Keep the container port off the public internet. The security group or firewall should allow inbound traffic only from the proxy.
4. Give the partner `https://<worker-host>/webhooks/anchor` and the webhook secret out of band. See [docs/anchor-webhook.md](../anchor-webhook.md) for headers, signatures, status mapping, and retry rules.
5. Verify `GET https://<worker-host>/health` returns `200` with `"service": "worker"`.
6. Verify a bad signature on `POST /webhooks/anchor` returns `401`, not a timeout.

Example reverse proxy (Caddy) on the same host:

```text
worker.example.org {
  reverse_proxy 127.0.0.1:3002
}
```

Docker example with the port bound to loopback only:

```bash
docker run -d --name shambashield-worker \
  --restart unless-stopped \
  -p 127.0.0.1:3002:3002 \
  --env-file /etc/shambashield/worker.env \
  -v shambashield-weather:/app/snapshots/weather \
  shambashield-worker:testnet
```

## Startup and checks

Start the worker after the database migrations succeed. On startup it registers all eleven queues and schedules and then binds the HTTP listener. Check logs for `Worker started` and `Worker HTTP server listening`, then call:

```bash
curl -fsS http://127.0.0.1:3002/health
```

If the webhook route returns 503, check that all four `ANCHOR_*` variables are set. If the process exits immediately, check `DATABASE_URL`, `STELLAR_NETWORK`, and the contract addresses.

## Shutdown and recovery

Send `SIGTERM` for a graceful stop. The worker stops the HTTP listener, stops `pg-boss` gracefully, and closes the database pool. `chain_transactions` reserves each outbound chain transaction before send, so a restart skips pending, submitted, or confirmed keys instead of double-sending. Failed keys can retry.
