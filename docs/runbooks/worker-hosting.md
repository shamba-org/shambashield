# Worker hosting and public webhook ingress

**Status:** Deployment bundle is ready in `deploy/worker/` (Docker Compose + Caddy HTTPS ingress). A hosting provider is not chosen and no worker is deployed yet. Use Stellar local or Testnet only. The worker refuses Mainnet.

The worker runs `pg-boss` and the scheduled jobs in one long-lived process. It also serves one small HTTP listener:

| Path | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Process health. Returns `{ status: "ok", service: "worker", network, anchorConfigured }` |
| `/webhooks/anchor` | `POST` | Signed anchor cash-out status webhooks. Returns 503 until all four `ANCHOR_*` values are set |

The listener starts even when anchor settings are blank. `GET /health` works immediately; the webhook route returns 503 until the anchor partner is configured.

## Build the container

The repository root contains `Dockerfile.worker` and `.dockerignore`. The image excludes `.env`, `worker.env`, keys, local snapshots, and build output.

```bash
docker build -f Dockerfile.worker -t shambashield-worker:testnet .
```

The image defaults to `WORKER_HTTP_HOST=0.0.0.0` and port `3002`, and declares a health check against `/health`.

## Deploy with public HTTPS ingress

The deployment bundle is in `deploy/worker/`:

- `compose.yaml`: builds the worker, keeps port `3002` on an internal Docker network, and runs Caddy with public ports `80` and `443`.
- `Caddyfile`: obtains and renews the HTTPS certificate for `WORKER_PUBLIC_HOST` and forwards only `/health` and `/webhooks/anchor` to `worker:3002`.
- `worker.env.example`: template for all operator-supplied worker and ingress values. Compose owns `NODE_ENV`, listener host/port, and the snapshot directory.
- `scripts/deploy-worker.sh`: validates the env file, runs `docker compose config`, builds and starts the stack, then waits for `https://<host>/health`. Set `WORKER_ENV_FILE` to use a different env file path.

The `worker-deploy` CI job runs `pnpm worker:deploy:check` on every push and pull request. The check validates the deploy script syntax, parses `worker.env.example` with the worker env parser, confirms that every deploy-required key is documented, checks the Compose and Caddy settings, and runs real Compose parsing and Caddy validation in CI.

Host requirements: Linux with Docker Engine and the Compose plugin, Python 3, curl, and bash. Steps on the deployment host:

1. Point a public DNS `A` or `AAAA` record for `WORKER_PUBLIC_HOST` at the host. Open inbound TCP ports `80` and `443` and UDP `443`; Caddy needs port `80` for the certificate challenge and redirect.
2. Copy the env template and fill every value. Keep it private:

   ```bash
   cp deploy/worker/worker.env.example deploy/worker/worker.env
   chmod 600 deploy/worker/worker.env
   ```

3. Apply all database migrations and make sure the API and worker use the same PostgreSQL database.
4. Run the deployment script:

   ```bash
   bash scripts/deploy-worker.sh
   ```

   The script refuses missing required values, placeholder hostnames such as `worker.example.org`, Mainnet network or passphrase settings, invalid contract/keeper/signer/anchor values, and bad PII key-ring values. It prints the health URL and the partner webhook URL.

5. Confirm the public endpoints from another machine:

   ```bash
   curl -fsS https://<worker-host>/health
   # Expected: {"status":"ok","service":"worker","network":"testnet","anchorConfigured":true}

   curl -i -X POST https://<worker-host>/webhooks/anchor \
     -H 'content-type: application/json' \
     -H 'x-anchor-timestamp: 1767225600' \
     -H 'x-anchor-signature: 0000000000000000000000000000000000000000000000000000000000000000' \
     -d '{}'
   # Expected: 401 INVALID_SIGNATURE (not a timeout or 503).
   ```

6. Give the partner `https://<worker-host>/webhooks/anchor` and `ANCHOR_WEBHOOK_SECRET` out of band. See [docs/anchor-webhook.md](../anchor-webhook.md) for headers, signatures, status mapping, and retry rules.

Manual start is also supported:

```bash
docker compose --env-file deploy/worker/worker.env -f deploy/worker/compose.yaml up -d --build
docker compose --env-file deploy/worker/worker.env -f deploy/worker/compose.yaml ps
```

To use a different env file manually, set `WORKER_ENV_FILE` to its absolute path and pass the same path to `--env-file`.

Do not publish port `3002` directly to the public internet. Caddy is the only public listener, and it accepts only `/health` and `/webhooks/anchor`. Caddy stores certificates in the `shambashield-worker_caddy_data` volume; keep that volume so restarts do not request new certificates. Weather snapshots persist in the `shambashield-worker_weather_snapshots` volume at `/app/snapshots/weather`.

## Worker environment values

Set these in `deploy/worker/worker.env` or the hosting provider's secret settings. Do not commit values or put them in the image. `scripts/deploy-worker.sh` requires all values marked “Required” and checks the PII key ring and hostname format.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `WORKER_PUBLIC_HOST` | Required for Compose + Caddy | none | Public DNS hostname for HTTPS ingress. Used by Compose and Caddy, not by the worker process. |
| `DATABASE_URL` | Required | none | PostgreSQL connection URL. Use the same database as the API after migrations. |
| `NODE_ENV` | Set by Compose | `development` locally, `production` in `Dockerfile.worker` | Runtime mode. Production requires explicit PII keys. |
| `STELLAR_NETWORK` | Required | `testnet` | `testnet` or `local` only. `mainnet` is refused at startup. |
| `STELLAR_RPC_URL` | Recommended; required by deploy script | `https://soroban-testnet.stellar.org` | Testnet Soroban RPC endpoint. Must use HTTPS for Testnet deployment. |
| `STELLAR_NETWORK_PASSPHRASE` | Optional | Derived from `STELLAR_NETWORK` | Must be the Testnet passphrase: `Test SDF Network ; September 2015`. Never use the Mainnet passphrase. |
| `COVER_POOL_CONTRACT_ID` | Required for chain jobs and deploy | none | Deployed CoverPool contract C-address. |
| `USDC_SAC_ADDRESS` | Required for full worker and deploy | none | Deployed USDC/SHUSD Stellar Asset Contract C-address. |
| `HORIZON_URL` | Optional | `https://horizon-testnet.stellar.org` | Horizon endpoint for keeper balance alerts. |
| `WEATHER_MODE` | Optional | `snapshot` | Use `live` in deployment to call ClimateSERV CHIRPS and NASA POWER. `snapshot` is for local proof runs. |
| `WEATHER_SNAPSHOT_DIR` | Set by Compose | `snapshots/weather` locally; `/app/snapshots/weather` in Compose | Directory for prepared snapshots and live raw provider responses. Compose mounts a persistent volume here. |
| `WEATHER_HTTP_TIMEOUT_MS` | Optional | `30000` | Per-request timeout for live weather providers. |
| `KEEPER_SECRET` | Required for keeper/signing jobs and deploy | none | Testnet keeper secret used by finalize, claim, and oracle transaction jobs. Never commit it. |
| `KEEPER_ADDRESS` | Optional | Derived from `KEEPER_SECRET` | Keeper public address for balance alerts. |
| `ORACLE_SIGNER_1_URL` | Required with all oracle pairs | none | HTTP endpoint for oracle signer 1. |
| `ORACLE_SIGNER_1_KEY` | Required with all oracle pairs | none | Oracle signer 1 Ed25519 public key, 64 hex characters. |
| `ORACLE_SIGNER_2_URL` | Required with all oracle pairs | none | HTTP endpoint for oracle signer 2. |
| `ORACLE_SIGNER_2_KEY` | Required with all oracle pairs | none | Oracle signer 2 Ed25519 public key, 64 hex characters. |
| `ORACLE_SIGNER_3_URL` | Required with all oracle pairs | none | HTTP endpoint for oracle signer 3. |
| `ORACLE_SIGNER_3_KEY` | Required with all oracle pairs | none | Oracle signer 3 Ed25519 public key, 64 hex characters. |
| `PII_ENCRYPTION_KEYS` | Required outside local development; deploy requires this or `PII_ENCRYPTION_KEY` | none | JSON map of key version to 64-hex key, for example `{"v1":"<64 hex>","v2":"<64 hex>"}`. Shared with the API so the re-encryption job can rotate keys. |
| `PII_ENCRYPTION_KEY_VERSION` | Optional with `PII_ENCRYPTION_KEYS` | Highest `vN` key in the map | Active key version for new ciphertext and re-encryption. Must name a key in `PII_ENCRYPTION_KEYS`. |
| `PII_ENCRYPTION_KEY` | Alternative to `PII_ENCRYPTION_KEYS` | none | Single 64-hex key. Use only when not rotating with a key ring. Required outside local development. |
| `ANCHOR_PROVIDER` | Required for webhook and cash-out jobs; deploy requires all four | none | Anchor partner name. |
| `ANCHOR_BASE_URL` | Required with all anchor values | none | Anchor HTTP API base URL. HTTPS is required except on loopback HTTP for local use. |
| `ANCHOR_API_KEY` | Required with all anchor values | none | Anchor API bearer key. Never commit it. |
| `ANCHOR_WEBHOOK_SECRET` | Required with all anchor values | none | HMAC-SHA256 secret for inbound webhook signatures. Never commit it. |
| `WORKER_HTTP_HOST` | Set by Compose to `0.0.0.0` | `127.0.0.1` locally | Worker listener address. Keep loopback locally; inside the container Compose binds all interfaces on the private Docker network only. |
| `WORKER_HTTP_PORT` | Set by Compose to `3002` | `3002` | Internal worker listener port. Do not publish it directly. |

Set the three oracle signer URL/key pairs together or leave all six blank. Set all four `ANCHOR_*` values together or leave all four blank. On a standalone `pnpm --filter @shambashield/worker dev` run, jobs that need missing keeper, signer, contract, or anchor settings fail with a clear error until those values are set.

Live weather requires the CHIRPS and NASA POWER licenses and latency to be accepted under [docs/pilot/data-license.md](../pilot/data-license.md). Missing or partial provider data fails the evaluation; it never fills zero.

## Startup and checks

Start the worker after the database migrations succeed. On startup it registers all eleven queues and schedules and then binds the HTTP listener. Check logs for `Worker started` and `Worker HTTP server listening`, then call:

```bash
curl -fsS http://127.0.0.1:3002/health
```

For Compose, use `docker compose --env-file deploy/worker/worker.env -f deploy/worker/compose.yaml logs -f worker caddy`. If the webhook route returns 503, check that all four `ANCHOR_*` variables are set. If the process exits immediately, check `DATABASE_URL`, `STELLAR_NETWORK`, and the contract addresses.

## Shutdown and recovery

Send `SIGTERM` for a graceful stop. Compose allows 45 seconds, which covers the worker's 30-second `pg-boss` graceful stop timeout. The worker stops the HTTP listener, stops `pg-boss` gracefully, and closes the database pool. `chain_transactions` reserves each outbound chain transaction before send, so a restart skips pending, submitted, or confirmed keys instead of double-sending. Failed keys can retry.
