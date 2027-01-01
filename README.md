# ShambaShield

Satellite-triggered drought payouts for smallholder farmer cooperatives on Stellar.

**Live demo:** https://shambashield.vercel.app

The landing page explains the product and use case. It also has a visitor demo login: the sign-in page prefills the demo email, and one click opens the shared read-only demo workspace. No invite code is needed for the demo. The demo user can read the workspace, but every write route returns 403 `READ_ONLY_SESSION`. The live demo is wired to a fresh Testnet-only CoverPool contract `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW` with a new Testnet admin key, cooperative key, oracle signers, and test SHUSD asset. It has one active demo batch (5 farmers, 50 SHUSD liability). The original Phase 0 proof remains archived on its original contract. No Mainnet deployment or real funds are involved.

## Why ShambaShield

- **Problem.** A dry season can erase a smallholder farmer's income. Slow claim forms and manual loss checks delay help, and many farmers cannot prove losses on paper.
- **Who pays.** Cooperatives pay one premium for member cover. A licensed insurer, MGA, or donor sponsor funds the payout pool and carries the risk. ShambaShield is the software platform, not the insurer in the first pilot.
- **Why Stellar and Soroban.** Low fees and fast finality make many small payouts affordable. USDC is a stable payout asset, and Soroban smart contracts make the payout rule, balances, and transactions public.
- **Why satellite rainfall triggers.** CHIRPS daily rainfall and an independent NASA-POWER check give two data sources. Two of three oracle signers approve each observation, and a challenge window lets anyone contest it. Farmers do not fill claim forms.
- **Pilot plan.** One country, one region, one cooperative, one season, one peril (drought), and 100 to 500 farmers. The Phase 0 Testnet proof is complete. Next steps are an independent audit, partner sign-off, and a capped Mainnet pilot.
- **Honest risks.** The contract is not audited. The proof uses synthetic weather snapshots, test funds (SHUSD), test-only keys, and a fake anchor. No real farmer data or real money is used. Mainnet is not deployed.

## Verify the proof in 1 minute

The completed Phase 0 proof is archived on the original Stellar Testnet contract. The live demo runs on the replacement contract below. You do not need keys or a local database.

- Current live demo contract: [`CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW`](https://stellar.expert/explorer/testnet/contract/CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW)
- Archived Phase 0 proof contract: [`CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`](https://stellar.expert/explorer/testnet/contract/CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX)
- Drought batch 1 (triggered): [proposal tx](https://stellar.expert/explorer/testnet/tx/14ceea853c71a31e17edc60db8fcdb36a0c50116c10bbd95b063d444cffbde45) and [finalize tx](https://stellar.expert/explorer/testnet/tx/5ae149d0b3f3378f1bf3e18758e35d0607ba6911865c5293531d12a41953cf84)
- Normal batch 2 (expired): [proposal tx](https://stellar.expert/explorer/testnet/tx/8176f9f237c89e4ed1d636e5705c235e8e69695a54244b14d01a0a47a5a01ece) and [finalize tx](https://stellar.expert/explorer/testnet/tx/383bf15575596418b61b942e10bcaa870b8b36e4172426a71fc1b02ad37ab232)
- Full record with all 16 transaction hashes: [docs/phase-0-proof.md](docs/phase-0-proof.md)

Run the read-only check:

```bash
pnpm install --frozen-lockfile
pnpm verify:proof
```

`scripts/verify-proof.ts` checks that all 16 proof transactions succeeded on Testnet. It also reads the chain and checks the pool balance, reserve, admin multisig, and both batch outcomes. It never signs and never needs secrets. Set `STELLAR_RPC_URL` or `HORIZON_URL` to override the default Testnet endpoints. Use `scripts/smoke-testnet.ts` for the environment-based config smoke check.

### Visual proof

| Public transparency | Drought batch detail | Sign-in |
| --- | --- | --- |
| ![Public transparency page](docs/screenshots/public-transparency.png) | ![Drought batch detail](docs/screenshots/public-drought-batch.png) | ![Sign-in page](docs/screenshots/sign-in.png) |

These screenshots show the local web app with the same Phase 0 proof data that is seeded into the live demo at [shambashield.vercel.app](https://shambashield.vercel.app). The public pages were loaded with Testnet proof events replayed into the database by `scripts/chain-backfill.ts`. The UI labels the payout asset "USDC"; this Testnet proof uses test SHUSD. The live site adds a visitor demo login. Creating or submitting new batches on the live site has not been run yet.

> **Status: first local cooperative slice with a completed Phase 0 Testnet proof and a replacement live demo contract.** The shared Merkle helpers, fixed Merkle vectors, and `CoverPool` contract methods are implemented and tested locally. The API and web app have a local fake-data flow for invite-code sign-in, farmer CSV import, local draft batch creation, a Merkle payout preview, and wallet-signed Testnet transaction preparation. Worker job code is implemented and tested. `CoverPool` is deployed and initialized on Testnet as the archived Phase 0 proof deployment with contract ID `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`. Two proof batches were registered through the API and resolved: one triggered with 5 confirmed Testnet claims, one expired. The fake-anchor cash-outs were marked paid and daily reconciliation matched; see `docs/phase-0-proof.md`. The live demo now uses a fresh Testnet replacement contract `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW` with new admin, cooperative, and oracle keys, a new test SHUSD asset, 500,000 test SHUSD funded, and one active demo batch registered through the live API. The contract is not audited. Mainnet is not deployed. No real-money payout has occurred.

## What it does

ShambaShield is drought cover for smallholder farmer cooperatives. A cooperative buys cover for its members. Satellite rainfall data decides if the season was too dry. If it was, a Stellar smart contract pays each covered farmer in USDC. A local anchor turns the USDC into mobile money.

Farmers do not fill claim forms. The payout rule is public and based on rainfall data.

## Who it is for

- **Cooperative managers:** enroll members in one batch and pay one premium.
- **Cooperative field agents:** add farmers by form or CSV.
- **Smallholder farmers:** receive a payout without paperwork.
- **Risk partners and donors:** see the pool, the rules, and proof of payment.
- **ShambaShield operations:** run the pilot and clear exceptions.
- **Auditors and regulators:** check public chain records and stored data snapshots.

The first pilot targets one country, one region, one cooperative, one season, one peril (drought), and 100 to 500 farmers.

## How it works

1. A cooperative enrolls farmers and builds one cover batch.
2. The cooperative pays a premium and signs one Stellar transaction.
3. Weather workers fetch CHIRPS daily rainfall and an independent check source.
4. Two of three oracle signers approve one observation. A 48-hour challenge window opens.
5. After the challenge window, the batch is final. If rainfall is strictly below the threshold, claims open.
6. A keeper submits Merkle claims. The contract pays each enrolled Stellar account in USDC.
7. An anchor cashes out USDC to mobile money.

## Pinned Stellar tool versions

This project targets Stellar Hacks: Full Orbit and pins one Stellar toolchain. Do not mix versions. Update these values in one commit across the docs and CI.

| Tool | Pinned version |
| --- | --- |
| Stellar network protocol | Protocol 30 "Bell" |
| Stellar CLI | `30.0.1` |
| Soroban Rust SDK (`soroban-sdk`) | `30.0.0` |
| Stellar JavaScript SDK (`@stellar/stellar-sdk`) | `17.4.0` |
| Node.js | `24.22.1` (minimum `22.12`; `.nvmrc` pins CI and local use) |
| pnpm | `12.31.0` (`packageManager` in `package.json`) |
| Rust toolchain | `1.101.0` (`rust-toolchain.toml`) |
| Protocol target | Mainnet and Testnet, Protocol 30 |

Source: Stellar Hacks: Full Orbit Resources (December 2026).

Other scaffold versions are pinned in the lockfile and package manifests. See `ARCHITECTURE.md` for the full stack.

## Repository layout

```text
apps/
  web/        Next.js cooperative, operations, and public UI
  api/        Fastify API: auth, validation, batch preparation, audit
  worker/     Weather, oracle proposal, chain sync, claims, cash-out, reconciliation
packages/
  contracts/  Rust Soroban CoverPool contract
  stellar/    Stellar client, bindings, transaction builders, event parsing
  shared/     Pure TypeScript money, rainfall, Merkle, and Zod schemas
  db/         PostgreSQL schema with Drizzle ORM
  config/     Shared ESLint and TypeScript configuration
scripts/      Local setup and check scripts
docs/         Runbooks, decisions, pilot checklists
tests/        End-to-end tests and fixtures
```

## Current status

| Area | State |
| --- | --- |
| Docs and README | Written |
| Monorepo structure | Scaffolded |
| Data models (`packages/db`, `packages/shared`) | Initial Drizzle migration, local migration command, and fake cooperative seed implemented |
| Shared Merkle helpers and fixed vectors | Implemented in `packages/shared`; one fixture is verified by TypeScript and Rust tests |
| `CoverPool` contract | Methods, accounting, auth, Merkle checks, oracle checks, events, and local tests implemented. Native Rust tests pass; Wasm build and bindings drift check run in CI |
| API | Health endpoint, invite-code sign-in, session checks, org role checks, actor audit, farmer CSV import/edit, draft batch create/list/view, wallet-signed prepare/confirm for batch registration, challenge, and admin resolve, payout proof preview, public routes, and ops routes |
| Worker | Weather snapshot evaluation, oracle proposal and signing, batch finalize, chain sync, claim keeper, cash-out submit/poll, reconciliation, and ops alert jobs implemented with tests. The entry point starts pg-boss, registers all eleven queues and workers, and schedules recurring sweeps. It refuses Mainnet |
| Web | Invite-code sign-in and session gate, farmer import, batches and batch detail with wallet panels, ops health/exceptions/reconciliation views, and public pages. No live web submission flow has run yet |
| Contract deployment | Current live demo: fresh Testnet replacement contract `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW`, initialized with new admin/cooperative/oracle keys, funded with 500,000 test SHUSD, and one active batch registered through the live API. Archived Phase 0 proof deployment at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`: both proof batches resolved (one triggered with 5 confirmed claims, one expired), fake-anchor cash-outs paid, reconciliation matched. Not audited. Mainnet is not deployed. The Testnet deploy script refuses Mainnet |
| Pilot partners and legal sign-off | Not done |

Nothing in this repository moves real money yet. The local demo flow creates drafts only. `CoverPool` is deployed on Testnet for the Phase 0 proof, and the live proof completed with test-only keys, synthetic weather snapshots, test SHUSD, and a fake anchor: one triggered batch paid 5 confirmed Testnet claims, one batch expired, all 5 fake-anchor cash-outs reported paid, and reconciliation matched. Mainnet is not deployed. Do not use it with real farmer data.

### Current live demo deployment (replacement contract)

- Pool contract: `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW`
- Test SHUSD SAC: `CDJTW2K6LXY6437IMEXL4V2TUP44TAAWUWO4XI3XVIL4P5ZJ436FZ7RP`
- Deploy tx `f1069fc67e4c3cc08b83e63f57bd2ad62144a6b8925cd80e0c6a742389c42913`; init tx `fa9372af4319a094c2234fb499d355ef4da37baca4cab4963af559a89bc55084`; cooperative registration tx `809b5600160bf4ac483a9df93d3f4434815049c38889ef72758306023b5e7946`; funding tx `876e2100d9f5a9774204e1fa82c25dd3fef016fa29c1a392e7a25f38e8c67c7c`
- Admin, capital provider, pause guardian, and risk challenger: `GBQMQT25ZWFWX4B7LGG7O2KWHSSHWVSONE4KRDKX7IYG5SQ4GF6N6OXD` (single Testnet demo key; not multisig)
- Cooperative settlement wallet: `GAAWHJBW42UQ2PYRMAX3V3K3P3YSPWSEGSOSWGLV7Z7NBEURCKWSQ7M7`
- Active batch 1 (`2027 Long Rains Demo`): register tx `4b62357ccc2fed585faa0e10dc75ed94625eaea382089a34b268d786707f1101`; 5 farmers, 10 SHUSD each, 50 SHUSD liability; Merkle root `e0cdef746d1d92e86a6e88d56c05534461eb1a34b1f94ce90fcb7a90462c2c43`
- Full current record: `packages/contracts/deployments/testnet.json`. Original Phase 0 proof record: `packages/contracts/deployments/testnet-phase0-proof.json`.

### Archived Phase 0 proof at a glance

- Pool contract: `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`
- Test SHUSD SAC: `CDUG22T5JHJWWHCQHEEQGQFQHL7QVC7S2FWAZUTANRTTY7NNTWWTFZFR`
- Deploy tx `74507f74efe1653d0f385682172a805c7a39d19b18bef1403f9cfbe14553853e`; init tx `e10ab3f8fcb60b885e0a63a3bce852a3e33c003218b78f8b744884aba71cf20a`; funding tx `77b00ed4a08c50c85b876cedbd4916c408522beabecca7d6a4ae36b620490cc7`; cooperative registration tx `8b25bf61e029fbf7537dbfedae459af927c4c5ee1c0c2243698cd9260d496363`
- Drought batch (on-chain ID 1, triggered): register tx `0b202f20adb7aad7d02a8bd4a452ea5a015303c0c2edebd55dac8adfc0642303`; proposal tx `14ceea853c71a31e17edc60db8fcdb36a0c50116c10bbd95b063d444cffbde45`; finalize tx `5ae149d0b3f3378f1bf3e18758e35d0607ba6911865c5293531d12a41953cf84`
- Normal batch (on-chain ID 2, expired): register tx `86aedbb9c518b03e4388a5f29f9ac325f468d51dcd0b2e0a9459df5980c8d6a2`; proposal tx `8176f9f237c89e4ed1d636e5705c235e8e69695a54244b14d01a0a47a5a01ece`; finalize tx `383bf15575596418b61b942e10bcaa870b8b36e4172426a71fc1b02ad37ab232`
- Admin: 2-of-3 Stellar multisig account `GAY3DGGQCYSURL5IALOZ6W5AGZUXZDMO3QXP4L6V7L5Q4VN26QG4LR6W` with thresholds 2/2/2; setup tx `88a967b1b39d12b815ac37ba37d15c2c2b44f8c32f474e8a297bc7d737353043`.
- Confirmed claims: 5, all 10 SHUSD each. Full transaction list and reconciliation totals are in [docs/phase-0-proof.md](docs/phase-0-proof.md).

## How to run

### Prerequisites

- Node.js `24.22.1` (minimum `22.12`)
- pnpm `12.31.0`
- Docker (for local PostgreSQL)
- Rust and Stellar CLI `30.0.1` (only needed for contract work)

### Start the local slice

```bash
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
# Edit .env and set AUTH_SESSION_SECRET before continuing (see below).
docker compose up -d postgres
pnpm --filter @shambashield/db db:migrate
pnpm --filter @shambashield/db db:seed
pnpm dev
```

Set `AUTH_SESSION_SECRET` in `.env` to a random string of at least 32 characters before you start the API. For example, run `openssl rand -hex 32` and paste the output. Sign-in does not work without this key.

`pnpm dev` starts the API on `http://localhost:3001` and the web app on `http://localhost:3000`.

Check the API health endpoint:

```bash
curl http://localhost:3001/health
```

Open `http://localhost:3000/sign-in`. Enter the demo email `demo-agent@shambashield.test` and the code printed by `pnpm --filter @shambashield/db db:seed`. Each seed run prints a new single-use code that expires after 24 hours. Run `db:seed` again if you need a new code. Sessions last 12 hours. `OPS_ADMIN_EMAILS` in `.env` lists the emails that can open the operations pages; the example file allows the demo agent. To enable the one-click demo login locally, set `DEMO_LOGIN_EMAIL=demo-agent@shambashield.test` in the API and web environments. The live demo has this enabled.

After sign-in, open `http://localhost:3000/farmers` and upload `tests/fixtures/farmers.csv`. The fixture has five fake farmers in one grid cell. On the live site the same file is prefilled, so the demo needs one click on “Import demo farmers”. Then open `http://localhost:3000/batches` and create a batch. The batch detail screen shows the local Merkle root and payout proofs.

The batch stays in `draft` status. It is not submitted to Testnet, and every payout stays `unconfirmed`. Stop local services with `docker compose down`.

### Run the worker

The worker uses pg-boss on the same local PostgreSQL database. It supports `local` and `testnet` only and refuses to start on Mainnet. It uses the worker values from `.env.example`: `HORIZON_URL`, `WEATHER_SNAPSHOT_DIR`, `WEATHER_MODE` (`snapshot` by default, or `live` for ClimateSERV CHIRPS and NASA POWER), `WEATHER_HTTP_TIMEOUT_MS`, and optional `KEEPER_SECRET`, `KEEPER_ADDRESS`, the three `ORACLE_SIGNER_n_URL` and `ORACLE_SIGNER_n_KEY` pairs, and the four `ANCHOR_*` values. Live mode archives the exact raw provider response and SHA-256 under `WEATHER_SNAPSHOT_DIR/raw`.

```bash
pnpm --filter @shambashield/worker dev
```

The worker starts all eleven job queues and schedules them: weather and oracle proposal every 5 minutes, chain sync every 10 seconds, finalize and claim keeper every minute, cash-out submit and poll every 5 minutes, reconcile at minute 0 each hour, unresolved alerts at minute 15 each hour, expiry cleanup, row-cap maintenance, and old read-audit retention every 15 minutes, and PII key-ring re-encryption at minute 30 each hour. Jobs that need keeper, signer, contract, or anchor settings fail with a clear error until those values are set. Cash-out jobs call the configured anchor partner over HTTP. Set `ANCHOR_PROVIDER`, `ANCHOR_BASE_URL`, `ANCHOR_API_KEY`, and `ANCHOR_WEBHOOK_SECRET` together. The adapter refuses Mainnet. It requires HTTPS, except plain HTTP on a loopback host for local use. It calls `POST {baseUrl}/cashouts` and `GET {baseUrl}/cashouts/{externalId}`, sends `Authorization: Bearer {apiKey}` and `Idempotency-Key: cashout:{claimId}`, and expects `{ externalId, status }`. Webhook checks use HMAC-SHA256 over `{timestamp}.{rawBody}` and reject timestamps older than 5 minutes or replayed signatures. See [docs/anchor-webhook.md](docs/anchor-webhook.md) for the partner webhook contract.

The worker starts a small HTTP listener on `WORKER_HTTP_HOST:WORKER_HTTP_PORT` (default `127.0.0.1:3002`) for `GET /health`. When all four `ANCHOR_*` values are set, it also serves `POST /webhooks/anchor`; otherwise that route returns 503. The deployment bundle in `deploy/worker/` runs the worker with a Caddy HTTPS reverse proxy that exposes only `/health` and `/webhooks/anchor`. Copy `deploy/worker/worker.env.example` to `deploy/worker/worker.env`, fill it, then run `bash scripts/deploy-worker.sh`. See [docs/runbooks/worker-hosting.md](docs/runbooks/worker-hosting.md) for the full worker environment value table, DNS and port steps, and HTTPS ingress. The partner sends the `x-anchor-signature` and `x-anchor-timestamp` headers and a JSON body `{ claimId, externalId, status }`. The worker checks the signature, matches the stored `externalId`, and updates the cash-out status to `pending`, `paid`, `failed`, or `reversed`. A terminal status cannot move back to an earlier status, and `paid` can only move to `reversed`. Unknown claims return 404, mismatched IDs and status conflicts return 409, bad signatures return 401, and bad payloads return 400. The listener refuses Mainnet.

### Run the Phase 0 proof helpers

These scripts support the Testnet proof and local testing. They are test tools only. They do not use real money. Never use production keys.

- `scripts/oracle-signer-local.ts` is a local test oracle signer. It holds one Ed25519 seed in memory and serves `GET /health` and `POST /sign`. Start three instances with distinct `ORACLE_LOCAL_SEED` values (64 hex characters) and distinct ports (default `4101`). The printed signer public key is the matching `ORACLE_SIGNER_n_KEY`, and the local URL is `ORACLE_SIGNER_n_URL`. Include the `/sign` path in the URL, for example `http://127.0.0.1:4101/sign`:

  ```bash
  ORACLE_LOCAL_SEED=<64-hex-test-seed> PORT=4101 pnpm exec tsx scripts/oracle-signer-local.ts
  ```

- `scripts/anchor-fake.ts` is a fake anchor partner. It needs `ANCHOR_FAKE_API_KEY` and optional `PORT` (default `4110`). It rejects Mainnet. Use its URL and key in the worker's `ANCHOR_BASE_URL` and `ANCHOR_API_KEY`, set `ANCHOR_PROVIDER=fake`, and set a test `ANCHOR_WEBHOOK_SECRET` so all four anchor settings are present. The fake anchor returns `pending` first and `paid` on the second status check:

  ```bash
  ANCHOR_FAKE_API_KEY=<test-key> PORT=4110 pnpm exec tsx scripts/anchor-fake.ts
  ```

- `scripts/verify-proof.ts` is the one-command archived proof check. It reads `packages/contracts/deployments/testnet-phase0-proof.json`, checks all 16 proof transactions on Testnet, and compares pool and batch state with `docs/phase-0-proof.md`. It needs no environment variables. Run it with `pnpm verify:proof`.

- `scripts/smoke-testnet.ts` is a read-only check. It reads the pool configuration from Testnet and compares it with `packages/contracts/deployments/testnet.json`. It needs `COVER_POOL_CONTRACT_ID` and `USDC_SAC_ADDRESS`:

  ```bash
  COVER_POOL_CONTRACT_ID=CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW \
  USDC_SAC_ADDRESS=CDJTW2K6LXY6437IMEXL4V2TUP44TAAWUWO4XI3XVIL4P5ZJ436FZ7RP \
  pnpm exec tsx scripts/smoke-testnet.ts
  ```

- `scripts/chain-backfill.ts` replays contract events into a fresh local database. It needs `START_LEDGER` and reads `DATABASE_URL`, `STELLAR_RPC_URL`, and `COVER_POOL_CONTRACT_ID` from the environment or the repo-root `.env`. Start at or before the first contract event. For the current live demo contract, `START_LEDGER=6555330` works; for the archived Phase 0 proof contract, use `6549013`:

  ```bash
  START_LEDGER=6555330 pnpm exec tsx scripts/chain-backfill.ts
  ```

The proof record is in [docs/phase-0-proof.md](docs/phase-0-proof.md).

### Run checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @shambashield/web build
```

Run the integration and end-to-end flow tests against a local Postgres database. Start the local Postgres first (`docker compose up -d postgres`):

```bash
pnpm test:integration
```

The tests use `TEST_DATABASE_URL` or `DATABASE_URL` if set, otherwise the local `.env.example` default. They refuse non-local hosts. They cover the API flow, worker integration, and end-to-end flows such as sign-in, farmer import, draft batches, wallet-signed submissions, chain sync, triggers, payouts, and reconciliation.

### Work on the database

The initial schema migration is in `packages/db/migrations/`. Generate a new migration after schema changes:

```bash
pnpm --filter @shambashield/db db:generate
```

Check that the migrations apply to a fresh local Postgres database. Start the local Postgres first. The check creates and drops a temporary database and only allows a localhost connection:

```bash
pnpm --filter @shambashield/db db:check:migration
```

It uses `DATABASE_URL` if set, otherwise the local `.env.example` default. Apply migrations to the local database with `db:migrate`. Seed the fake cooperative and agent with `db:seed`. The CSV import creates fake farmers, encrypted at rest.

The local slice accepts fake data only. In development, blank `PII_ENCRYPTION_KEY` and `PHONE_HASH_KEY` use fixed fake-data fallback keys. Set both values in production.

### Work on the contract

```bash
cargo fmt --check --manifest-path packages/contracts/Cargo.toml
cargo clippy --manifest-path packages/contracts/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path packages/contracts/Cargo.toml
```

Regenerate the fixed Merkle vectors with `pnpm vectors:generate`. Do not edit `tests/fixtures/merkle-vectors.json` by hand.

Deployment scripts are in `packages/contracts/scripts/`. `build.sh` builds the Wasm with Stellar CLI `30.0.1`, and `deploy-testnet.sh` deploys and initializes the contract atomically through its constructor on Testnet only, and refuses Mainnet, reused role addresses, or a non-2-of-3 admin account. The contract is not audited. `packages/contracts/deployments/testnet.json` records the current live demo Testnet deployment with status `deployed` and contract ID `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW`. The archived Phase 0 proof deployment with contract ID `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX` is in `packages/contracts/deployments/testnet-phase0-proof.json`. Proof transactions and live demo transactions are listed in `docs/phase-0-proof.md`. `packages/contracts/deployments/mainnet-pilot.json` still shows status `not_deployed` with null IDs and hashes.

### Environment variables

Copy `.env.example` to `.env` and fill the blank values. Never commit `.env`. Required variables are validated at process start.

- `AUTH_SESSION_SECRET` signs session tokens. Use a random string of at least 32 characters. If it is blank, the API starts without a session verifier: sign-in returns 503 and protected routes return 401.
- `OPS_ADMIN_EMAILS` is a comma-separated list of emails that can use operations routes. The example value allows the demo agent.
- `PII_ENCRYPTION_KEY` and `PHONE_HASH_KEY` protect farmer data at rest. In development, blank values use fixed fake-data fallback keys. Set both values outside local development. For key rotation, use `PII_ENCRYPTION_KEYS` (JSON version map) and `PII_ENCRYPTION_KEY_VERSION`; old versions stay readable. The worker's hourly `reencrypt-pii` job moves farmer names and phone numbers to the active key version. Maintenance deletes `farmers.listed` read-audit rows older than 90 days.

## What is not built yet

- Independent contract audit.
- A real anchor partner and live mobile-money cash-out on Testnet. The Phase 0 proof used synthetic weather snapshots, test-only keys, and a fake anchor; it shows the contract, worker, and cash-out adapter flow, not a real partner integration.
- A live Testnet run of challenge, dispute, and admin-resolve paths, bad oracle signatures, or too-few signer failures. These paths have automated contract and worker tests, but the live proof ran only trigger and expiry batches.
- Real farmer wallet onboarding and trustline setup. The live proof used funded Testnet accounts with SHUSD trustlines; failed claim retries have automated API tests.
- Mainnet deployment. Mainnet stays undeployed until after the audit and pilot sign-off.
- A selected worker host. The Compose + Caddy deployment setup and required environment values are documented in [docs/runbooks/worker-hosting.md](docs/runbooks/worker-hosting.md). Remaining auth hardening, such as email magic links, also remains. The read-only demo account is implemented and deployed. See [docs/pilot/launch-gates.md](docs/pilot/launch-gates.md) for remaining launch gates.

## Build order

1. `packages/shared`: money, rainfall, Merkle helpers, and Merkle test vectors (implemented).
2. `packages/contracts`: `CoverPool` logic, invariants, and tests (implemented; local native tests pass; Phase 0 Testnet proof deployment done; Mainnet deployment pending audit).
3. `packages/db`: migrations and seed data (migrations, fake cooperative seed, and auth code tables implemented).
4. `packages/stellar`: bindings, event parsing, and transaction builders (implemented and tested).
5. `apps/api`, `apps/worker`, and `apps/web`: sign-in, org roles, CSV import, draft batches, wallet-signed chain preparation, Merkle preview, worker jobs and scheduling, ops views, and public pages implemented. Live Phase 0 Testnet proof completed with confirmed test payouts; see `docs/phase-0-proof.md`.
6. Run an independent audit, then start a capped Mainnet pilot.

## Documentation

- [PRD.md](PRD.md): product scope, users, payout rules, and success criteria.
- [ARCHITECTURE.md](ARCHITECTURE.md): full design, data model, and security rules.
- [ARCHITECTURE_ESSENTIALS.md](ARCHITECTURE_ESSENTIALS.md): short outline for contributors and agents.
- [project_structure.md](project_structure.md): folder layout and module boundaries.
- [AGENTS.md](AGENTS.md): rules for coding agents.
- [CLAUDE.md](CLAUDE.md): Claude-specific rules.
- [docs/phase-0-proof.md](docs/phase-0-proof.md): Phase 0 Testnet proof record, archived proof contract, and current live demo deployment facts.
- [docs/dorahacks-submission.md](docs/dorahacks-submission.md): DoraHacks BUIDL submission draft for Stellar Hacks: Full Orbit.
- [docs/anchor-webhook.md](docs/anchor-webhook.md): anchor partner webhook contract for local and Testnet.

## Security and license

- Never commit private keys, seeds, API tokens, or `.env` values.
- Never put farmer names, phone numbers, or exact plot locations on chain.
- Report security issues to the repository owner. Do not open a public issue with exploit details.

Licensed under the Apache License 2.0. See [LICENSE](LICENSE).
