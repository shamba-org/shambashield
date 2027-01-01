# AGENTS.md

This file tells coding agents how to work on ShambaShield. Read it before you change anything.

## 1. Read order

1. `ARCHITECTURE_ESSENTIALS.md` — short list of critical decisions.
2. `PRD.md` — what the product must do and who it serves.
3. `ARCHITECTURE.md` — full design, data model, and tech stack.
4. `project_structure.md` — folder layout and module boundaries.
5. This file.

If two documents conflict, stop and ask. Do not pick one silently.

## 2. Current state

The repository has a local cooperative slice and a Phase 0 Testnet proof deployment. Shared Merkle helpers, fixed vectors, and `CoverPool` contract logic are implemented and tested. The Drizzle migration, local migration and seed commands, API farmer CSV import, draft batch creation, Merkle payout preview, wallet-signed chain preparation, auth, worker jobs, and web screens are implemented. `CoverPool` is deployed and initialized on Testnet at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`, and two proof batches were registered and resolved through the API. The Phase 0 proof completed with one triggered batch, one expired batch, 5 confirmed Testnet claims, 5 fake-anchor cash-outs, and a matched reconciliation; see `docs/phase-0-proof.md`. Mainnet is not deployed, the contract is not audited, and no real-money payout has occurred. Do not describe a stub or an unconfirmed step as working. Do not add a new package or service without a clear need.

## 3. Hard rules

- Never commit, print, or log private keys, seeds, API tokens, or `.env` values.
- Never sign, submit, or deploy a Stellar Mainnet transaction unless the user explicitly asks for that exact action. Default to Testnet.
- Never push, open a pull request, deploy, or publish unless the user asks.
- Never put farmer names, phone numbers, exact plot locations, or other PII on chain.
- Never use floating point for money or rainfall. Use integer USDC stroops and integer `mm_x100`.
- Never use JavaScript `number` for money. Use `BigInt` or decimal strings at boundaries.
- Never change trigger math, payout rules, custody roles, admin powers, Merkle format, or contract state without explicit approval.
- Never add a token, DAO, bridge, second chain, second stablecoin, or new external service without explicit approval.
- Never weaken, skip, or delete a failing test to make a check pass.
- Never use real farmer data in tests, fixtures, screenshots, or logs.
- Never report a transaction as paid before final on-chain confirmation. Distinguish `submitted`, `confirmed`, and `failed`.
- Never invent transaction hashes, contract IDs, test results, or partner integrations.
- Never edit an applied database migration. Add a new migration.
- Never add an admin method that can withdraw reserved funds or block valid claims.
- Never add a contract upgrade function. The contract is immutable in v1.

## 4. Units and time

- Money: USDC stroops. `1 USDC = 10_000_000` stroops.
- Rainfall: `mm_x100`. One millimeter is `100`.
- Trigger rule: `rainfall_mm_x100 < threshold_mm_x100`. Equal is not a trigger.
- Time in contract and API: UTC Unix seconds.
- Calendar dates: store the IANA timezone with the batch. Convert local dates to UTC once.
- Payout amount: fixed per batch, in stroops. No floating point.
- Validate that token decimals are 7 before accepting a USDC contract.

### Pinned Stellar versions

Use the Stellar Hacks: Full Orbit toolchain in local work, CI, and deployment:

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


## 5. Contract work

Read the full architecture before touching Rust.

- `CoverPool` is one immutable contract per season and asset.
- Admin is a Stellar 2-of-3 multisig account. Contract auth uses `require_auth`.
- Oracle: three Ed25519 signer keys. Two distinct signatures are required.
- Batch states: `Active`, `Proposed`, `Disputed`, `Triggered`, `Expired`.
- Challenge window: 48 hours. Manual fallback grace: 7 days after `evaluation_ts`.
- `finalize_batch` is permissionless after the challenge window.
- `claim` is permissionless, pays only the enrolled Stellar account address, and pays once.
- V1 rejects contract or smart-account payout addresses.
- Merkle leaf and proof format must match exactly across Rust and TypeScript. Use shared test vectors.
- Use checked arithmetic. No unchecked add, subtract, multiply, or cast on money.
- Mark a leaf claimed before the token transfer.
- Use domain separation in Merkle hashes and oracle signatures.
- No unbounded loops over enrollment lists. Use Merkle proofs.
- Extend storage TTL on persistent storage access.
- Do not store PII in contract state or events.
- Add or update tests for every state change, auth check, and failure path.
- Keep events versioned. Do not rename an event without updating sync and tests.

Before a contract change, ask if it changes state layout, event schema, oracle format, Merkle format, admin powers, or money movement.

## 6. API, worker, web, and database work

### API

- Use Zod for input and output validation.
- Enforce session, organization scope, and role on every request.
- Use an `Idempotency-Key` for money-state POST requests.
- Build unsigned XDR for cooperative and admin transactions. Do not sign them in the API.
- Use database transactions for batch creation, enrollment import, and money-state changes.
- Never accept payout amount, threshold, contract ID, or issuer from the client for an existing batch.
- Errors have a stable code, a plain message, and a request ID.

### Worker

- Every job is idempotent and has a capped retry count.
- Check database and chain state before submitting a claim.
- Simulate before submit. Do not blindly retry an ambiguous failed transaction.
- Store the transaction hash before waiting for confirmation.
- Chain sync is resumable from the last cursor. Process events idempotently.
- Chain state is the source of truth for batch state, claims, and pool balance.
- Stop cash-out creation and alert when reconciliation has an unexplained mismatch.
- Missing weather days or source disagreement must stop automatic proposal.

### Web

- Call the API. Do not import database or server signing code.
- Use server components by default. Use client components for forms, wallet signing, and live state.
- Show `submitted`, `confirmed`, and `failed` clearly. Do not show unconfirmed payouts as paid.
- Public pages show aggregate data only.
- Mask phone numbers by default. Full values need an explicit permission.
- Render imported CSV data as text, not HTML. Never execute formulas.

### Database

- Schema lives in `packages/db`. Do not duplicate DDL in apps.
- Use constraints for unique wallet per batch, unique enrollment per farmer per batch, and unique claim per enrollment.
- Store money as `BIGINT` stroops and rainfall as `INTEGER` mm_x100.
- Encrypt names and phone numbers at the application layer. Look up phones by keyed hash.
- Write an audit record for manual actions and money-state changes.
- Keep migrations append-only.

## 7. Dependencies and structure

- Start with pnpm workspaces. Do not add Turborepo, Nx, Redis, Kafka, or Kubernetes without a measured need.
- Shared pure code goes in `packages/shared`. It must stay browser-safe.
- Stellar client and contract bindings go in `packages/stellar`.
- Do not put business decisions in `packages/stellar`.
- Do not import an app from a package. Do not create cycles.
- Add a dependency only when the project cannot reasonably do the job without it. Pin it in the lockfile.
- Do not upgrade major versions during the pilot unless the task asks for it.

## 8. Expected commands

Use the real scripts in `package.json` when they exist. If a script is missing, report it. Do not invent one.

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo fmt --check --manifest-path packages/contracts/Cargo.toml
cargo clippy --manifest-path packages/contracts/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path packages/contracts/Cargo.toml
```

Run the smallest check that covers your change. For example, run the contract tests for a contract change and one focused API test for an API change. Do not run broad suites, browser tests, or mainnet smoke tests unless the task needs them.

## 9. Workflow

1. Read the relevant docs and find the exact requirement.
2. For a multi-step task, state a short plan before editing.
3. Make the smallest change that satisfies the requirement.
4. Add or update focused tests for money, auth, state, and failure paths.
5. Update docs if behavior, data, APIs, or operations change.
6. Run the smallest check that covers the change.
7. Report what changed, what you checked, and what you did not check.
8. Answer the three hard questions below.

## 10. Stop and ask

Ask the user before:

- Changing trigger math, threshold comparison, payout amount, or liability.
- Changing custody, key roles, multisig, oracle threshold, or admin powers.
- Changing contract state, storage, events, Merkle format, or oracle payload.
- Adding a chain, stablecoin, anchor, weather source, or other external service.
- Deploying to Mainnet or moving real funds.
- Changing legal wording, consent text, or insurance claims.
- Making a destructive change to data, migrations, or keys.

## 11. Hard questions

Before you finish, answer these in your notes or final message:

1. **What would break?** Name the failure modes in your change. Include data, chain, partner, key, and user failure where relevant.
2. **What edge cases are we missing?** List handled and unhandled cases. Do not hide an unhandled case.
3. **What is overengineered?** Name anything you added that the pilot does not need. Remove it or justify it.

Also check the hard-question sections in `PRD.md`, `ARCHITECTURE.md`, `ARCHITECTURE_ESSENTIALS.md`, and `project_structure.md` when your change touches those areas.

## 12. Done means

- The requested change is complete.
- The smallest relevant check passes, or the failure is reported with the cause.
- No secret, real PII, or mainnet action slipped in.
- Docs and tests match the code.
- Money, PII, and admin boundaries are intact.
- The three hard questions have honest answers.
