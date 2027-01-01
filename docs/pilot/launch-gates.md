# Launch gates

**Status:** Pre-launch tracking list. This is not legal advice. Mainnet remains blocked until every gate is closed with evidence.

| Gate | State | Evidence or next action |
| --- | --- | --- |
| Read-only public demo account | Live verified | `users.read_only` (migration `0004`) applied; production API returns `readOnly: true` for demo login and 403 `READ_ONLY_SESSION` for mutating routes; web hides write controls and labels the demo read-only. |
| Single Testnet admin key replaced by multisig | Tooling ready; live rotation pending | `deploy-testnet.sh` now requires two distinct admin signer signatures and verifies a 2-of-3 admin account on Testnet Horizon before deploying. The live Testnet demo record still uses one key for admin, capital, pause, and risk; rotate it only with custody approval. |
| Role separation before Mainnet | Deploy guard ready; live record pending | `deploy-testnet.sh` rejects any reuse across admin, capital provider, pause guardian, and risk challenger. The live `testnet.json` still reuses one address until the new deployment is made. |
| Atomic deploy plus initialize | Code ready; Testnet rehearsal pending | The contract now initializes through `__constructor`, and `deploy-testnet.sh` sends deploy plus constructor config in one transaction (no `SKIP_DEPLOY_CONTRACT_ID` partial state). Rust tests pass (21 unit, 2 integration); bindings updated. Rehearse on Testnet before replacing the live demo deployment. |
| Durable chain transaction idempotency | Code ready (worker and API) | `chain_transactions` reservation store wired into oracle-propose, finalize-ready, and claim-keeper, plus API wallet-signed confirms for batch register, challenge, and admin resolve. Pending, submitted, and confirmed keys skip; failed keys retry; timeouts keep the recorded hash so a retry cannot resend. |
| PII key rotation and read-audit retention | Code ready (worker) | Hourly `reencrypt-pii` job moves farmer names and phone numbers from old key-ring versions to the active version in idempotent batches. Maintenance deletes `farmers.listed` read-audit rows older than 90 days while keeping write audit records. The worker is not hosted yet. |
| Worker hosting and public webhook ingress | Compose + Caddy setup ready; host not chosen | `deploy/worker/compose.yaml`, `Caddyfile`, `worker.env.example`, and `scripts/deploy-worker.sh` build the worker and expose only `/health` and `/webhooks/anchor` through public HTTPS. [worker-hosting.md](../runbooks/worker-hosting.md) documents every worker environment value. Select a host, point DNS at it, fill `worker.env`, and run the deploy script. |
| Live CHIRPS and NASA POWER fetching | Code ready; live verification pending | Set `WEATHER_MODE=live`. The adapters call ClimateSERV CHIRPS and NASA POWER, preserve exact raw responses with SHA-256, and fail on missing or partial days. Confirm licenses, latency, and a live season before relying on it. |
| Independent contract audit | Open | Book an independent auditor. Do not claim the contract is audited. |
| Legal and data-license sign-off | Open | Counsel must approve pilot-country legal basis, consent text, data retention, and CHIRPS/NASA licenses. See [data-license.md](data-license.md). |
| Partner sign-off | Open | Name the cooperative, risk carrier or sponsor, and anchor partner. See [partner-checklist.md](partner-checklist.md). No partner is confirmed yet. |
| Live Testnet challenge, dispute, and admin-resolve tests | Open | Automated tests exist. Run a live Testnet exercise for challenge, dispute, resolve, bad oracle signatures, and too-few signer failures before Mainnet. |
| Migration before deployment | Operations step | Apply `0003_security_hardening.sql` and `0004_read_only_demo_user.sql` to the live database before deploying the updated API or worker. |
| Mainnet deployment | Blocked | Keep `packages/contracts/deployments/mainnet-pilot.json` at `not_deployed` until all gates above are closed. |
