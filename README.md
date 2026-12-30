# ShambaShield

Satellite-triggered drought payouts for smallholder farmer cooperatives on Stellar.

> **Status: first local cooperative slice.** The shared Merkle helpers, fixed Merkle vectors, and `CoverPool` contract methods are implemented and tested locally. The API and web app have a local fake-data flow for farmer CSV import, local draft batch creation, and a Merkle payout preview. No contract is deployed or audited. No Testnet or Mainnet contract ID or transaction hash exists yet. No batch is active on Testnet and no payout is confirmed.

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
| `CoverPool` contract | Methods, accounting, auth, Merkle checks, oracle checks, events, and local tests implemented. Native Rust tests pass; Wasm build not checked |
| API | Health endpoint, `GET /api/orgs`, farmer CSV import and list, local draft batch create/list/view, and local payout proof preview. Auth and chain submission routes return `501 NOT_IMPLEMENTED` |
| Worker | Job and adapter stubs only |
| Web | Cooperative farmers, batches, and batch detail screens connected to the local API. No sign-in and no Testnet submission |
| Contract deployment | Not done. No Testnet or Mainnet contract ID yet |
| Pilot partners and legal sign-off | Not done |

Nothing in this repository moves real money yet. The local batch flow creates drafts only. It does not register a batch on Testnet, create claims, or confirm any payout. Do not use it with real farmer data.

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
docker compose up -d postgres
pnpm --filter @shambashield/db db:migrate
pnpm --filter @shambashield/db db:seed
pnpm dev
```

`pnpm dev` starts the API on `http://localhost:3001` and the web app on `http://localhost:3000`.

Check the API health endpoint:

```bash
curl http://localhost:3001/health
```

Open `http://localhost:3000/farmers` and upload `tests/fixtures/farmers.csv`. The fixture has five fake farmers in one grid cell. Then open `http://localhost:3000/batches` and create a batch. The batch detail screen shows the local Merkle root and payout proofs.

The batch stays in `draft` status. It is not submitted to Testnet, and every payout stays `unconfirmed`. Stop local services with `docker compose down`.

### Run checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @shambashield/web build
```

Run the API integration test against a temporary local Postgres database. Start the local Postgres first (`docker compose up -d postgres`):

```bash
pnpm test:integration
```

The integration test uses `TEST_DATABASE_URL` or `DATABASE_URL` if set, otherwise the local `.env.example` default. It refuses non-local hosts. It creates a unique temporary database, applies migrations, seeds fake data, imports the fake farmer CSV, creates a draft batch, checks every payout proof against the Merkle root, confirms no claim rows exist, and drops the database.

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

Deployment scripts are in `packages/contracts/scripts/`. They are stubs until the contract is audited and ready for Testnet. Deployment records in `packages/contracts/deployments/` honestly show `not_deployed` with null IDs and hashes.

### Environment variables

Copy `.env.example` to `.env` and fill the blank values. Never commit `.env`. Required variables are validated at process start.

## What is not built yet

- Wasm build check, Testnet deployment, and transaction hashes for `CoverPool`.
- Independent contract audit.
- Testnet batch submission, weather proposals, claims, and confirmed payouts.
- Authentication, organization roles, and wallet signing.
- Weather adapters, oracle signing, chain sync, claim keeper, cash-out, and reconciliation.
- Public pages beyond the placeholder view, operations screens, and single-farmer form editing.

## Build order

1. `packages/shared`: money, rainfall, Merkle helpers, and Merkle test vectors (implemented).
2. `packages/contracts`: `CoverPool` logic, invariants, and tests (implemented; local native tests pass; deployment pending).
3. `packages/db`: migrations and seed data (initial migration and fake cooperative seed implemented).
4. `packages/stellar`: bindings and transaction builders (still stubs).
5. `apps/api`, `apps/worker`, and `apps/web`: local CSV import, draft batch, and Merkle preview implemented; chain submission, worker jobs, and claims still pending.
6. Testnet deployment, then an independent audit, then a capped mainnet pilot.

## Documentation

- [PRD.md](PRD.md): product scope, users, payout rules, and success criteria.
- [ARCHITECTURE.md](ARCHITECTURE.md): full design, data model, and security rules.
- [ARCHITECTURE_ESSENTIALS.md](ARCHITECTURE_ESSENTIALS.md): short outline for contributors and agents.
- [project_structure.md](project_structure.md): folder layout and module boundaries.
- [AGENTS.md](AGENTS.md): rules for coding agents.
- [CLAUDE.md](CLAUDE.md): Claude-specific rules.

## Security and license

- Never commit private keys, seeds, API tokens, or `.env` values.
- Never put farmer names, phone numbers, or exact plot locations on chain.
- Report security issues to the repository owner. Do not open a public issue with exploit details.

Licensed under the Apache License 2.0. See [LICENSE](LICENSE).
