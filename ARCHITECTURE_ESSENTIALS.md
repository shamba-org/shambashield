# ShambaShield Architecture Essentials

**Read this first.** This is the short outline of critical decisions. Full details are in `ARCHITECTURE.md`. If this file and the full architecture disagree, stop and ask. Do not guess.

## 1. Product boundary

- Product: drought cover for smallholder farmer cooperatives.
- Buyer: cooperative, aggregator, microfinance partner, or NGO.
- Beneficiary: farmer with one primary plot in one rainfall grid cell.
- V1: one country, one region, one season, one peril, one cooperative, 100 to 500 farmers.
- One rule per batch: seasonal rainfall is strictly below the threshold.
- One fixed payout per farmer per batch. No partial payout tiers in v1.
- ShambaShield is the software platform. A licensed insurer, MGA, or donor sponsor carries the risk.
- Legal sign-off and an independent audit are launch gates.

## 2. Non-negotiable rules

- No private keys or secrets in the repository.
- Platform does not custody cooperative, risk-pool, or farmer keys.
- No farmer PII on chain. No names, phone numbers, or exact plots on chain.
- Money uses integer USDC stroops. Never use floating point for money.
- Rainfall uses integer hundredths of a millimeter.
- Time uses UTC timestamps. Calendar dates carry an IANA timezone.
- No admin sweep of unclaimed payouts.
- Pause can stop new batches only. It cannot stop finalization or valid claims.
- Contract has no upgrade function. New season means a new audited deployment.
- Chain state is the source of truth for batch state, claims, and pool balance.
- Every money action is idempotent and reconciled.

## 3. Chain and contract

- Network: Stellar Testnet first; Stellar Mainnet only for the approved pilot.
- Asset: USDC Stellar Asset Contract (SAC), 7 decimals.
- Contract: one immutable `CoverPool` per season and asset.
- Admin: Stellar 2-of-3 multisig account.
- Oracle: three signer keys. Two distinct signatures are required.
- Challenge window: 48 hours after a proposal.
- Manual fallback: admin multisig can resolve after `evaluation_ts + 7 days` if no proposal.
- Registered cooperative wallets only can create batches.
- Maximum batch size: 2,000 enrollments. Maximum Merkle proof depth: 32.
- Payouts: Merkle proof, one claim per leaf, USDC sent directly to the enrolled Stellar account.
- V1 wallets: Stellar account addresses only. Reject contract or smart-account addresses.
- Claim window: open until paid. Do not expire or sweep claims.

### Contract states

`Active -> Proposed -> Triggered` or `Expired`

`Proposed -> Disputed -> Triggered` or `Expired`

`Active -> Triggered` or `Expired` through manual fallback after grace.

### Contract methods

- `__constructor(config)` atomically at deployment by the configured admin (admin auth is required)
- `pause_enrollment(flag)` by pause guardian
- `register_cooperative(address, org_ref, active)` by admin, for future batches
- `rotate_oracle_signers(keys, threshold)` by admin, only when no batch is `Proposed`
- `deposit_capital(amount)` by capital provider
- `withdraw_free_capital(amount, to)` by capital provider, free funds only
- `create_batch(...)` by registered cooperative wallet
- `propose_observation(...)` with two valid oracle signatures; each signature entry names the configured signer key
- `challenge_observation(batch_id, challenger, reason_hash)` by cooperative or risk challenger; `challenger` must authorize
- `finalize_batch(batch_id)` by anyone after the challenge window
- `resolve_batch(batch_id, triggered, evidence_hash)` by admin multisig in allowed cases
- `claim(batch_id, wallet, proof)` by anyone

### Contract invariants

- Reserved liability equals the unpaid liability of active and triggered batches.
- Free capital equals pool balance minus reserved liability.
- Batch liability equals `payout_amount * enrollment_count`, computed on chain.
- Premium can fund liability; check `free_capital + premium >= liability`.
- Expired batch liability is released; premium stays in the pool as free capital.
- No withdrawal can touch reserved liability.
- Total paid cannot exceed batch liability.
- A leaf pays once. Mark claimed before token transfer.
- Threshold trigger uses strict less-than.
- Observation payload includes contract ID, batch ID, rainfall, data hash, and observed time. Invalid cryptographic signatures fail the transaction; structural signature errors return `InvalidOracleSignatures`.
- Merkle leaf includes batch ID, wallet, and payout amount.
- Merkle odd-node rule: duplicate the last node at each level. Fixed vectors live in `tests/fixtures/merkle-vectors.json` and are verified by TypeScript and Rust tests.
- `__constructor` stores reserved liability and the next batch ID; both counters are instance storage beside config.

## 4. Off-chain system

- `apps/web`: Next.js cooperative, operations, and public UI. No direct DB access.
- `apps/api`: Fastify and Zod. Validates requests, prepares unsigned transactions, records audit data.
- `apps/worker`: weather, oracle proposal, chain sync, claim keeper, cash-out, reconciliation.
- `packages/contracts`: Rust Soroban contract.
- `packages/stellar`: Stellar client, contract bindings, transaction builders, event parsing.
- `packages/shared`: pure TypeScript money, rainfall, Merkle, and schema helpers.
- `packages/db`: Drizzle schema, client, migrations.
- PostgreSQL: PII, batch drafts, proof data, job state, audit log.
- `pg-boss`: background jobs. No Redis.
- Object storage: raw weather snapshots and evidence.
- KMS / secret manager: oracle, keeper, encryption, and deployment secrets.

### Data split

- Off chain: names, phone numbers, consent, exact plot coordinates, draft payout lists.
- On chain: batch rules, Merkle root, liability, status, weather hash, claim payments.
- Raw weather snapshots stay off chain with SHA-256 hashes.
- Phone numbers are encrypted and looked up by keyed hash.

### Main flows

1. Cooperative enrolls farmers, previews rules, signs one batch transaction, and pays premium.
2. Weather worker fetches primary and check data, verifies day coverage, and stores snapshots.
3. Oracle signers approve. Contract proposes. Challenge window runs.
4. Batch finalizes. Triggered batches open claims.
5. Keeper submits claim transactions. Contract pays farmer wallets.
6. Cash-out worker asks the anchor to pay mobile money.
7. Chain sync and reconciliation match chain and database records.

## 5. External partners

- Weather primary: CHIRPS daily rainfall at 0.05 degrees.
- Weather check: NASA POWER or another approved independent source.
- Weather disagreement or missing days stops automatic proposal.
- Anchor or wallet partner: one pilot partner for Stellar wallet and mobile-money cash-out.
- Oracle signers: three separate custodians. ShambaShield may run one. Two must be independent.
- USDC issuer rules and freeze risk must be disclosed.

## 6. Technology choices

- Node.js 24.22.1 (minimum 22.12), TypeScript, pnpm 12.31.0 workspaces.
- Next.js App Router, React, Tailwind CSS.
- Auth.js with email magic link and invite-only access.
- Fastify 5, Zod, Drizzle ORM, PostgreSQL 16.
- `pg-boss` for jobs. No Redis or Kafka.
- Rust 1.101.0, `soroban-sdk` 30.0.0, Stellar CLI 30.0.1. Native multisig and `require_auth`.
- Stellar RPC for simulation, submission, and events (Stellar JavaScript SDK 17.4.0, Protocol 30 "Bell").
- Vitest, Rust tests, PostgreSQL integration tests, Playwright for critical UI paths.
- Managed container host and managed PostgreSQL. No Kubernetes.
- S3-compatible object storage.

## 7. Hard questions

### What would break?

- Late, missing, or revised weather data.
- CHIRPS and check source disagreeing near the threshold.
- Oracle signer keys or admin multisig keys lost or compromised.
- Wrong payout address or frozen USDC address.
- Anchor outage, limit, or cash-out reversal.
- Underfunded pool after correlated drought.
- Contract bug or liability accounting error.
- Bad CSV data or duplicate wallets.
- RPC outage or keeper out of XLM.
- Legal structure or data license missing.

### Edge cases to keep visible

- Equal to threshold: no trigger.
- Missing day: no automatic proposal.
- Late proposal or challenge at the deadline: strict ledger-time boundary.
- Duplicate finalize or claim: second call must fail or be a no-op.
- Contract-address wallet: reject in v1.
- Payout address change after batch creation: old snapshot applies.
- Two farmers with one wallet: reject.
- Data revision after snapshot: never change an existing batch.
- Cash-out reversed after paid: record reversal; do not reuse claim.
- Manual resolution without evidence: do not resolve.
- Oracle rotation during open proposal: reject.

### Overengineered for v1

- Token, DAO, staking, staking oracle, or juror court.
- Multi-chain, multi-currency, multi-peril.
- Dynamic pricing or AI.
- Custom wallet or custody.
- Upgradeable proxy or timelock before pilot.
- Redis, Kafka, microservices, Kubernetes.
- Real-time weather streaming.
- Native app, SMS gateway, multi-language CMS before payouts work.
- On-chain identity or PII.
- Partial tiers before one trigger works.

## 8. When to stop and ask

Ask before changing any of these:

- Trigger math or threshold comparison.
- Payout amount, liability, or money units.
- Custody model, key roles, multisig, or oracle threshold.
- Contract state machine, storage layout, or events.
- Merkle leaf or proof format.
- Legal wording, consent text, or claims about insurance.
- Mainnet deployment or any real-money transaction.
- A new external data source, anchor, or chain.

## 9. Pinned tool versions

Use one toolchain for local work, CI, and deployment. Do not mix versions.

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

The Stellar network target is Protocol 30 "Bell" on Testnet and Mainnet.
