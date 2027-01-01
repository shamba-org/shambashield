# ShambaShield Project Structure

**Status:** Repository layout.  
**Current package:** Contract, API, worker, and web slices implemented and tested locally. Local PostgreSQL migration and fake seed, farmer CSV import, draft batch creation with Merkle payout preview, wallet-signed chain preparation, auth, worker jobs, and web screens are implemented. `CoverPool` is deployed and initialized on Testnet as the Phase 0 proof deployment at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`, with two proof batches registered and resolved. The Phase 0 proof completed with 5 confirmed Testnet claims, 5 fake-anchor cash-outs, and a matched reconciliation; see `docs/phase-0-proof.md`. The contract is not audited. Mainnet is not deployed. No real-money payout has occurred.
**Last updated:** 2027-01-01.

## 1. Top-level layout

```text
shambashield/
├── README.md
├── LICENSE
├── AGENTS.md
├── CLAUDE.md
├── PRD.md
├── ARCHITECTURE.md
├── ARCHITECTURE_ESSENTIALS.md
├── project_structure.md
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── eslint.config.js
├── vitest.config.ts
├── rust-toolchain.toml
├── .env.example
├── .gitignore
├── .editorconfig
├── .nvmrc
├── docker-compose.yml
├── .github/
│   └── workflows/
│       └── ci.yml
├── apps/
│   ├── web/
│   ├── api/
│   └── worker/
├── packages/
│   ├── contracts/
│   ├── stellar/
│   ├── shared/
│   ├── db/
│   └── config/
├── scripts/
├── docs/
│   ├── runbooks/
│   ├── decisions/
│   └── pilot/
└── tests/
    ├── e2e/
    └── fixtures/
```

The scaffold creates the folders below. A folder with no real file yet holds a `.gitkeep` file. Remove `.gitkeep` when the first real file lands.

## 2. Apps

### `apps/web`

Next.js App Router. Cooperative, operations, and public UI. No direct database access. No server-side transaction signing.

```text
apps/web/
├── app/
│   ├── (auth)/
│   │   └── sign-in/page.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx
│   │   ├── farmers/page.tsx
│   │   ├── batches/page.tsx
│   │   ├── batches/[id]/page.tsx
│   │   └── ops/
│   │       ├── exceptions/page.tsx
│   │       └── reconciliation/page.tsx
│   ├── public/
│   │   ├── page.tsx
│   │   └── batches/[id]/page.tsx
│   ├── layout.tsx
│   └── globals.css
├── components/
│   ├── farmers/
│   ├── batches/
│   ├── ops/
│   ├── public/
│   └── ui/
├── lib/
│   ├── api-client.ts
│   ├── auth.ts
│   └── format.ts
├── tests/
├── next.config.ts
├── package.json
└── tsconfig.json
```

Rules:

- Use server components by default. Add client components only for forms, wallet signing, or live state.
- Call `apps/api` for all data. Do not import `packages/db` or database clients.
- Wallet signing uses the cooperative's browser wallet. The web app receives unsigned XDR from the API and returns signed XDR to the API.
- Never display an unconfirmed transaction as paid. Show `submitted`, `confirmed`, or `failed` clearly.
- Public pages show aggregate data only. No farmer-level names, phones, or exact plots.

### `apps/api`

Fastify API. Auth, validation, batch preparation, audit records. No user fund custody.

```text
apps/api/
├── src/
│   ├── server.ts
│   ├── env.ts
│   ├── app.ts
│   ├── plugins/
│   │   ├── auth.ts
│   │   ├── db.ts
│   │   ├── errors.ts
│   │   └── security.ts
│   ├── routes/
│   │   ├── health.ts
│   │   ├── orgs.ts
│   │   ├── farmers.ts
│   │   ├── batches.ts
│   │   ├── challenges.ts
│   │   ├── resolutions.ts
│   │   ├── payouts.ts
│   │   ├── ops.ts
│   │   └── public.ts
│   ├── services/
│   │   ├── farmers.ts
│   │   ├── batches.ts
│   │   ├── batch-builder.ts
│   │   ├── tx-builder.ts
│   │   ├── eligibility.ts
│   │   ├── audit.ts
│   │   └── permissions.ts
│   └── lib/
│       ├── ids.ts
│       ├── pii.ts
│       ├── csv.ts
│       └── http.ts
├── test/
├── package.json
└── tsconfig.json
```

Rules:

- Add a route module only for one resource area. Keep SQL out of route handlers.
- Use Zod for request and response validation.
- Use database transactions for batch creation, enrollment import, and money-state changes.
- API signs no cooperative or admin transactions. It builds unsigned XDR.
- API never signs claim transactions. Claim signing is worker-only.
- No signed XDR, private key, or secret in logs or database.

### `apps/worker`

Background jobs. Weather, oracle proposal, chain sync, claims, cash-out, reconciliation.

```text
apps/worker/
├── src/
│   ├── index.ts
│   ├── env.ts
│   ├── jobs/
│   │   ├── weather-evaluate.ts
│   │   ├── oracle-propose.ts
│   │   ├── finalize-ready.ts
│   │   ├── chain-sync.ts
│   │   ├── claim-keeper.ts
│   │   ├── cashout-submit.ts
│   │   ├── cashout-poll.ts
│   │   ├── reconcile.ts
│   │   └── alert-unresolved.ts
│   ├── weather/
│   │   ├── provider.ts
│   │   ├── chirps.ts
│   │   ├── nasa-power.ts
│   │   └── coverage.ts
│   ├── oracle/
│   │   ├── payload.ts
│   │   ├── signer-client.ts
│   │   └── policy.ts
│   ├── chain/
│   │   ├── events.ts
│   │   ├── cursor.ts
│   │   └── submit.ts
│   ├── payouts/
│   │   ├── claim-service.ts
│   │   ├── anchor-adapter.ts
│   │   └── status.ts
│   └── lib/
│       ├── jobs.ts
│       ├── retry.ts
│       └── alerts.ts
├── test/
├── package.json
└── tsconfig.json
```

Rules:

- Each job is a small function with an idempotency key.
- Jobs do not call each other in process. They enqueue or schedule work through `pg-boss`.
- Chain writes go through one submit helper. It simulates, signs, submits, and records the hash.
- Do not retry an ambiguous failed transaction without checking chain state first.
- Store raw weather snapshots before using them.
- Keep provider-specific parsing inside the adapter. Jobs use the common provider interface.

## 3. Packages

### `packages/contracts`

Rust Soroban contract workspace.

```text
packages/contracts/
├── Cargo.toml
├── contracts/
│   └── cover-pool/
│       ├── Cargo.toml
│       ├── src/
│       │   ├── lib.rs
│       │   ├── types.rs
│       │   ├── errors.rs
│       │   ├── events.rs
│       │   ├── merkle.rs
│       │   ├── oracle.rs
│       │   ├── pool.rs
│       │   └── test.rs
│       └── tests/
│           └── integration.rs
├── scripts/
│   ├── build.sh
│   └── deploy-testnet.sh
└── deployments/
    ├── testnet.json
    └── mainnet-pilot.json
```

Rules:

- One contract crate in v1: `cover-pool`.
- No upgrade entry point.
- No unbounded loops over enrollment lists.
- All state-changing methods call `require_auth` for the correct role.
- Put money math in checked helper functions with tests.
- Shared Merkle test vectors come from `packages/shared`. Generate `tests/fixtures/merkle-vectors.json` with `pnpm vectors:generate`. Do not maintain two hand-written copies.
- Keep deployment records in `deployments/`. Do not put private keys there.

### `packages/stellar`

TypeScript Stellar client and contract bindings. Shared by API and worker. Not for browser use unless the file is explicitly browser-safe.

```text
packages/stellar/
├── src/
│   ├── config.ts
│   ├── network.ts
│   ├── contract-client.ts
│   ├── bindings/
│   │   └── cover-pool.ts
│   ├── tx/
│   │   ├── create-batch.ts
│   │   ├── propose-observation.ts
│   │   ├── challenge.ts
│   │   ├── finalize.ts
│   │   ├── resolve.ts
│   │   └── claim.ts
│   ├── events/
│   │   └── parse.ts
│   └── units.ts
├── test/
├── package.json
└── tsconfig.json
```

Rules:

- One place for network passphrase, RPC URL, contract ID, and USDC SAC address.
- Contract bindings must match the deployed Wasm. Regenerate after every contract change.
- Transaction builders return unsigned XDR. Signing happens in the caller or wallet.
- Event parsing is versioned. Unknown event versions fail closed and alert.
- Do not put business decisions in this package. It moves data and builds transactions.

### `packages/shared`

Pure TypeScript utilities and schemas. Safe for web, API, and worker. No database, filesystem, network, or Node-only APIs.

```text
packages/shared/
├── src/
│   ├── money.ts
│   ├── rainfall.ts
│   ├── merkle.ts
│   ├── time.ts
│   ├── ids.ts
│   ├── constants.ts
│   ├── errors.ts
│   └── schemas/
│       ├── farmer.ts
│       ├── batch.ts
│       ├── weather.ts
│       ├── claim.ts
│       └── api.ts
├── test/
├── package.json
└── tsconfig.json
```

Rules:

- All money conversion and formatting lives in `money.ts`.
- All rainfall parsing, comparison, and formatting lives in `rainfall.ts`.
- Merkle leaf and proof code lives in `merkle.ts`.
- `batch_id` is included in the leaf. `batch_id` is not optional.
- No floating point for money or rainfall.
- No environment variables in shared pure helpers. Pass config as arguments.

### `packages/db`

PostgreSQL schema, client, migrations, and seed data.

```text
packages/db/
├── src/
│   ├── schema/
│   │   ├── organizations.ts
│   │   ├── users.ts
│   │   ├── farmers.ts
│   │   ├── consents.ts
│   │   ├── batches.ts
│   │   ├── enrollments.ts
│   │   ├── weather.ts
│   │   ├── proposals.ts
│   │   ├── claims.ts
│   │   ├── cashouts.ts
│   │   ├── chain.ts
│   │   ├── reconciliation.ts
│   │   └── audit.ts
│   ├── client.ts
│   ├── seed.ts
│   └── index.ts
├── migrations/
├── test/
├── drizzle.config.ts
├── package.json
└── tsconfig.json
```

Rules:

- Schema is split by domain, not one giant file.
- Migrations are append-only. Never edit an applied migration.
- Use database constraints for uniqueness and money invariants where possible.
- No route logic in this package.
- Seed data uses fake names and fake phone numbers only.

### `packages/config`

Shared build and lint configuration only.

```text
packages/config/
├── eslint/
│   └── base.js
├── typescript/
│   ├── base.json
│   └── nextjs.json
└── package.json
```

Rules:

- No runtime code.
- App-specific settings stay in the app.

## 4. Scripts, docs, and tests

### `scripts/`

```text
scripts/
├── dev-db.sh
├── generate-test-vectors.ts
├── check-env.ts
└── smoke-testnet.ts
```

- `generate-test-vectors.ts` writes the fixed Merkle vectors in `tests/fixtures/merkle-vectors.json` for Rust and TypeScript tests.
- `smoke-testnet.ts` checks RPC, contract ID, USDC issuer, and read-only contract calls.
- Never put deploy keys or mainnet keys in scripts.

### `docs/`

```text
docs/
├── runbooks/
│   ├── oracle-outage.md
│   ├── challenged-trigger.md
│   ├── anchor-failure.md
│   ├── wrong-wallet.md
│   ├── chain-sync-outage.md
│   └── multisig-recovery.md
├── decisions/
│   └── 0001-record-architecture-decisions.md
└── pilot/
    ├── partner-checklist.md
    ├── data-license.md
    └── consent-script.md
```

- Add a short decision record for any choice that changes money, custody, data, or contract rules.
- Runbooks are operation steps, not theory. Test them before mainnet.

### `tests/`

```text
tests/
├── e2e/
│   ├── cooperative-flow.spec.ts
│   ├── trigger-flow.spec.ts
│   └── payout-flow.spec.ts
└── fixtures/
    ├── farmers.csv
    ├── weather/
    └── merkle-vectors.json
```

- E2E tests use Testnet only.
- Fixtures use fake PII.
- Do not commit real farmer data, real phone numbers, or production snapshots.

## 5. Module boundaries

Allowed dependencies:

```text
apps/web       -> packages/shared
apps/api       -> packages/shared, packages/db, packages/stellar
apps/worker    -> packages/shared, packages/db, packages/stellar
packages/stellar -> packages/shared
packages/db    -> packages/shared
packages/shared -> no project packages
packages/contracts -> no TypeScript packages
```

Forbidden:

- `packages/shared` importing database, filesystem, network, or environment code.
- `apps/web` importing `packages/db` or database clients.
- `apps/web` importing server-only Stellar signing code.
- `packages/db` importing route handlers or React.
- `packages/contracts` calling external services.
- Circular imports between packages.
- Any package importing an app.

## 6. Naming and file rules

- TypeScript files: `kebab-case.ts`. React components: `PascalCase.tsx`.
- Rust files and functions: `snake_case`.
- Database tables: `snake_case`, plural.
- Environment variables: `SCREAMING_SNAKE_CASE`.
- API paths: plural nouns under `/api`.
- Contract event topics: `snake_case`, versioned at the event schema.
- One responsibility per file. Split a file when it has two unrelated jobs.
- No barrel `index.ts` files that create cycles. Import from the specific file.
- No default exports in shared or service code. Default exports are allowed where Next.js requires them.
- Keep functions pure when possible. Put IO at the edge.

## 7. Environment and configuration

- Commit `.env.example`. Never commit `.env`.
- Required variables are validated at process start with Zod. The process fails fast if a value is missing.
- Separate config for web, API, and worker. Do not expose server secrets to the browser.
- Never use a mainnet contract ID or issuer in a development config.
- Contract IDs and issuer addresses are config values, not code constants.
- Keeper keys and oracle keys come from the secret manager in deployed environments.

## 8. Hard questions

### 8.1 What would break?

- **Package boundary drift.** A developer imports the database into the web app or puts business logic into `packages/stellar`. Enforce boundaries with lint rules and review.
- **Generated binding drift.** Contract Wasm changes but TypeScript bindings or deployment records do not. Add a check that regenerates and compares bindings.
- **Migration conflicts.** Two branches add migrations with the same number. Use timestamps or a single migration owner. Never edit an applied migration.
- **Shared package uses Node APIs.** Web build fails or leaks server code. Keep `packages/shared` browser-safe and test it in the web build.
- **API and worker deploy different versions.** One expects an old event schema. Deploy compatible versions together and version event parsing.
- **Environment mix-up.** Testnet keys or contract IDs reach mainnet. Fail-fast config checks compare network and contract ID.
- **Contract artifact missing.** The deployed Wasm does not match the audited hash. Store the Wasm hash in the deployment record and verify before deploy.
- **Test fixture becomes real data.** A real CSV with farmer PII is committed. Use fake fixtures and a secret scanner.
- **Monorepo tooling becomes a project.** Turborepo, Nx, or a custom build system adds work without a real need. Start with pnpm scripts.

### 8.2 What edge cases are we missing?

- A package is added before it has a clear owner. Do not create a package for one file.
- A generated file is edited by hand. Mark generated files and fail review if changed manually.
- A contract function is renamed but old events remain in the database. Keep event parsers versioned and backward compatible during migration.
- A migration runs on an empty database and on an existing pilot database. Test both paths.
- A seed script runs against production. Gate seeds behind an environment check.
- The web app calls an API path that does not exist in the deployed API version. Use versioned API paths or a contract test.
- A deployment record has the contract ID but not the Wasm hash or USDC issuer. Require all three.
- A local developer uses Docker Compose while another uses a local Postgres. Keep one documented path and a health check.
- A worker and API both need a new table. Add the migration once in `packages/db`; do not duplicate DDL.
- A shared helper needs a database query. Move the logic to a service, not into `packages/shared`.
- A test requires a mainnet account. Testnet only. No mainnet tests in CI.
- A new partner adapter is added under a generic job. Keep partner code under its own adapter folder.

### 8.3 What is overengineered?

- Turborepo, Nx, Bazel, or a custom task runner before pnpm scripts are slow.
- A microservice per domain. Start with web, API, and worker.
- A separate contract per batch or per cooperative. One `CoverPool` per season is enough.
- A shared UI component library before three screens need the same component.
- A code generator framework for contract bindings. Use the Stellar CLI output and a small wrapper.
- Multiple database packages or one schema file per table with no domain grouping.
- A separate docs site. Markdown files are enough.
- A feature-flag service. Use config and environment gates.
- A separate staging cluster. One testnet environment and one pilot environment are enough.
- A custom event bus. `pg-boss` plus chain events is enough for the pilot.
- A dedicated `packages/testing` package before shared test utilities are repeated.
- A local blockchain explorer or indexer. Use Stellar RPC and public explorers.

If a new folder or package does not make a money flow safer, faster to verify, or easier to audit, do not add it.

## 9. Pinned tool versions

The repository pins the Stellar Hacks: Full Orbit toolchain. Use these exact versions in local work, CI, and deployment scripts.

| Tool | Pinned version |
| --- | --- |
| Stellar network protocol | Protocol 30 "Bell" |
| Stellar CLI | `30.0.1` |
| Soroban Rust SDK (`soroban-sdk`) | `30.0.0` |
| Stellar JavaScript SDK (`@stellar/stellar-sdk`) | `17.4.0` |
| Node.js | `24.22.1` (minimum `22.12`) |
| pnpm | `12.31.0` |
| Rust toolchain | `1.101.0` |

Versions follow the Stellar Hacks: Full Orbit Resources page (December 2026). Change these versions in one commit and update the lockfiles and CI at the same time.

The target network protocol is Protocol 30 "Bell".
