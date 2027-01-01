# Launch gates

**Status:** Pre-launch tracking list. This is not legal advice. Mainnet remains blocked until every gate is closed with evidence.

| Gate | State | Evidence or next action |
| --- | --- | --- |
| Read-only public demo account | Live verified | `users.read_only` (migration `0004`) applied; production API returns `readOnly: true` for demo login and 403 `READ_ONLY_SESSION` for mutating routes; web hides write controls and labels the demo read-only. |
| Single Testnet admin key replaced by multisig | Open | The live Testnet demo still uses one key for admin, capital, pause, and risk. Create independent 2-of-3 admin signers and distinct capital provider, pause guardian, and risk challenger addresses. Do not rotate the live key without custody approval. |
| Role separation before Mainnet | Open | Verify distinct addresses in the deployment record and on chain. Refuse a Mainnet deployment record that reuses one address across roles. |
| Atomic deploy plus initialize | Open | `deploy-testnet.sh` still sends deploy and initialize as two transactions. An atomic `__constructor` change needs Rust toolchain rebuild, contract tests, binding regeneration, and Testnet rehearsal before use. Current script is resumable with `SKIP_DEPLOY_CONTRACT_ID` if initialize fails. |
| Durable chain transaction idempotency | Code ready | `chain_transactions` reservation store wired into oracle-propose, finalize-ready, and claim-keeper. Pending, submitted, and confirmed keys skip; failed keys retry. |
| Worker hosting and public webhook ingress | Container and runbook ready; host not chosen | `Dockerfile.worker`, `GET /health`, always-on listener, and [worker-hosting.md](../runbooks/worker-hosting.md). Select a host, set secrets, mount persistent snapshot storage, and configure HTTPS ingress. |
| Live CHIRPS and NASA POWER fetching | Code ready; live verification pending | Set `WEATHER_MODE=live`. The adapters call ClimateSERV CHIRPS and NASA POWER, preserve exact raw responses with SHA-256, and fail on missing or partial days. Confirm licenses, latency, and a live season before relying on it. |
| Independent contract audit | Open | Book an independent auditor. Do not claim the contract is audited. |
| Legal and data-license sign-off | Open | Counsel must approve pilot-country legal basis, consent text, data retention, and CHIRPS/NASA licenses. See [data-license.md](data-license.md). |
| Partner sign-off | Open | Name the cooperative, risk carrier or sponsor, and anchor partner. See [partner-checklist.md](partner-checklist.md). No partner is confirmed yet. |
| Live Testnet challenge, dispute, and admin-resolve tests | Open | Automated tests exist. Run a live Testnet exercise for challenge, dispute, resolve, bad oracle signatures, and too-few signer failures before Mainnet. |
| Migration before deployment | Operations step | Apply `0003_security_hardening.sql` and `0004_read_only_demo_user.sql` to the live database before deploying the updated API or worker. |
| Mainnet deployment | Blocked | Keep `packages/contracts/deployments/mainnet-pilot.json` at `not_deployed` until all gates above are closed. |
