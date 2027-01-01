# ShambaShield Architecture

**Status:** Draft v0.1. Design plus implemented repository slice. Shared Merkle helpers, fixed vectors, `CoverPool` contract logic, API, worker jobs, auth, wallet signing, and web screens are implemented and tested locally. `CoverPool` is deployed and initialized on Testnet as the archived Phase 0 proof deployment at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`, with two proof batches registered and resolved. The Phase 0 proof completed with 5 confirmed Testnet claims, 5 fake-anchor cash-outs, and a matched reconciliation; see `docs/phase-0-proof.md`. The live demo now uses a fresh Testnet replacement contract `CBZER7Y6YFLV3LNDA44BJ376ET2TPUO3BLAQL46KJ7YASR3ZIRIMLTFW` with new admin, cooperative, and oracle keys and one active demo batch. The contract is not audited. Mainnet is not deployed. No real-money payout has occurred.
**Last updated:** 2027-01-01.

## 1. Design principles

1. **Stellar moves money. Off-chain systems hold private data.** Farmer names, phone numbers, and exact plots stay in PostgreSQL. The chain stores batch rules, commitments, and payouts.
2. **The platform does not custody funds or keys.** The contract holds the pool. A Stellar multisig controls admin actions. A wallet or anchor partner controls farmer wallets. ShambaShield runs a keeper that only pays fees for claims.
3. **Every payout is provable.** A payout list is committed as a Merkle root. A valid proof pays only the enrolled wallet and only once.
4. **No silent failure.** Jobs are idempotent. Chain state is the source of truth for money. A reconciliation job compares chain and database state.
5. **Simple first.** One chain, one stablecoin, one peril, one trigger rule per batch, one contract deployment per season.
6. **Trust is visible.** Oracle rules, challenge windows, manual resolutions, and payout records are public.

## 2. System context

```mermaid
flowchart LR
    COOP[Cooperative staff or agent] --> WEB[Web app]
    OPS[ShambaShield operations] --> WEB
    WEB --> API[API service]
    API --> DB[(PostgreSQL)]
    API --> OBJ[(Object storage)]
    WEB --> WALLET[Cooperative wallet]
    WALLET -->|signed Soroban tx| RPC[Stellar RPC]
    API -->|build tx| WEB

    ORACLE[Weather oracle worker] --> DATA[CHIRPS and check source]
    ORACLE --> OBJ
    ORACLE --> SIGN[Oracle signer services and KMS]
    ORACLE -->|signed observation| RPC

    KEEPER[Claim keeper worker] -->|claim tx| RPC
    RPC --> CONTRACT[CoverPool contract]
    CONTRACT --> USDC[(USDC on Stellar)]

    SYNC[Chain sync worker] --> RPC
    SYNC --> DB

    ANCHOR[Anchor or wallet partner] -->|mobile money| FARMER[Farmer phone]
    CLAIM[Payout and cash-out worker] --> ANCHOR
    CONTRACT -->|USDC| FARMER_WALLET[Farmer Stellar wallet]
    FARMER_WALLET --> ANCHOR

    PUBLIC[Public viewer] --> WEB
```

## 3. Components

| Component | Job | Trust level |
| --- | --- | --- |
| `apps/web` | Cooperative, operations, and public UI | User-facing; no direct database access |
| `apps/api` | Auth, validation, batch preparation, audit records, API | Trusted service; no custody of user funds |
| `apps/worker` | Weather jobs, chain sync, claims, cash-out, reconciliation | Trusted for scheduling; money actions are bounded by the contract |
| `packages/contracts` | Soroban `CoverPool` contract | Source of truth for pool money and batch state |
| `packages/stellar` | Stellar client, contract bindings, transaction builders, event parsing | Shared adapter for API and worker; no business decisions |
| PostgreSQL | PII, batch drafts, proof data, job state, audit log | Trusted; encrypted at rest |
| Object storage | Raw weather snapshots and evidence | Integrity checked by SHA-256 |
| Stellar RPC | Contract reads, transaction submission, events | Public network interface |
| USDC on Stellar | Premium, reserve, and payout asset | Issuer-controlled stablecoin |
| Weather sources | CHIRPS primary; NASA POWER independent check | External data; not trusted alone |
| Anchor or wallet partner | Farmer wallets, KYC, mobile-money cash-out | Regulated partner |
| KMS / secret manager | Admin, oracle, keeper, and encryption keys | Highest trust; separate from app data |

## 4. Tech stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Monorepo | pnpm 12.31.0 workspaces, TypeScript, Node.js 24.22.1 | One toolchain for web, API, worker, and shared code |
| Web | Next.js App Router, React, Tailwind CSS | Fast dashboard and public pages |
| Auth | Auth.js with email magic link and JWT session | Invite-only staff and cooperative accounts; no password store |
| API | Fastify 5, Zod | Small service, strong request validation |
| Database | PostgreSQL 16, Drizzle ORM | Relational money and audit data; typed migrations |
| Background jobs | `pg-boss` on PostgreSQL | Scheduling and retries without Redis or a message broker |
| Contracts | Rust, `soroban-sdk`, Stellar CLI | Native Stellar smart contracts |
| Contract auth | Native Stellar account multisig and `require_auth` | No custom upgrade or admin framework |
| Chain access | Stellar RPC for simulation, submission, and events | One interface for Soroban and contract events |
| Asset | USDC Stellar Asset Contract (SAC) | Liquid stablecoin with local anchor paths |
| Money values | Integer USDC stroops (`1 USDC = 10^7`) | No floating point |
| Rainfall values | Integer hundredths of a millimeter (`mm_x100`) | Exact threshold comparison |
| Weather processing | TypeScript worker with `geotiff` or approved point API adapter | Keep one worker runtime; hide source details behind an adapter |
| Object storage | S3-compatible storage; local filesystem in development | Keep raw weather files and evidence outside PostgreSQL |
| Secrets | Environment variables in development; KMS and secret manager in deployed environments | No keys in repository or database |
| Testing | Rust tests, Vitest, PostgreSQL integration tests, Playwright for critical UI paths | Cover money math and flows |
| Hosting | Managed container host and managed PostgreSQL; local Docker Compose | No Kubernetes in the pilot |
| Observability | Structured JSON logs, health checks, alerts, Sentry-style error capture | Trace jobs and money failures |

### Version policy

### Pinned Stellar versions

The hackathon pins one Stellar toolchain. Use these exact versions for all builds, tests, and deployments:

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

Pin exact versions in lockfiles. Do not upgrade major versions during the pilot without a reason and a test run. `soroban-sdk`, Stellar CLI, and contract Wasm must use one documented version set. CI must use the same versions as local development.

## 5. On-chain design

### 5.1 Deployment model

- One `CoverPool` contract per season and per asset. The pilot has one USDC pool.
- The contract is immutable. It has no upgrade function. A new season uses a new audited deployment.
- Claims stay open on the old contract until paid. Do not sweep unclaimed payouts.
- The contract is configured at deploy time with:
  - admin multisig address;
  - capital provider address;
  - pause guardian address;
  - risk challenger address;
  - three oracle signer public keys and a threshold of two;
  - USDC SAC address;
  - challenge window: 48 hours;
  - manual fallback grace: 7 days after the evaluation time.

### 5.2 Roles and powers

| Role | Can do | Cannot do |
| --- | --- | --- |
| Admin multisig (Stellar 2-of-3 account) | Register cooperatives; resolve a disputed batch; resolve a missing observation after the fallback grace; rotate oracle signers between batches | Withdraw reserved funds; change a payout list; change a batch threshold; block claims |
| Capital provider | Deposit USDC; withdraw only free, unreserved capital | Withdraw reserved liability |
| Cooperative | Create a batch for its own wallet; pay premium; challenge a proposed result | Edit an active batch; claim for another wallet; withdraw pool funds |
| Pause guardian | Stop new batch creation or new enrollment | Block finalization or valid claims |
| Oracle signers | Propose a rainfall observation with two signatures | Move funds; change rules |
| Keeper | Submit a valid claim; pay network fees | Choose a payout wallet or amount |
| Anyone | Finalize a proposed batch after the challenge window; submit a valid claim | Bypass proofs or status checks |

### 5.3 Contract state

```rust
struct Config {
    admin: Address,
    capital_provider: Address,
    pause_guardian: Address,
    risk_challenger: Address,
    usdc: Address,
    oracle_signers: Vec<BytesN<32>>, // three Ed25519 public keys
    oracle_threshold: u32,           // two
    challenge_window_secs: u64,      // 48 hours
    manual_grace_secs: u64,          // 7 days
    enrollment_paused: bool,
    open_proposals: u32,             // batches currently in Proposed
}

enum BatchStatus {
    Active,
    Proposed,
    Disputed,
    Triggered,
    Expired,
}

struct Batch {
    org_ref: BytesN<32>,             // hash of cooperative UUID
    grid_ref: BytesN<32>,            // hash of grid cell ID
    challenger: Address,             // cooperative settlement wallet
    season_start_ts: u64,
    season_end_ts: u64,
    evaluation_ts: u64,
    threshold_mm_x100: u32,
    payout_amount: i128,             // USDC stroops per farmer
    enrollment_count: u32,
    merkle_root: BytesN<32>,
    liability: i128,                 // payout_amount * enrollment_count
    status: BatchStatus,
    proposed_rainfall_mm_x100: Option<u32>,
    proposed_data_hash: Option<BytesN<32>>,
    proposed_at: Option<u64>,
    challenge_deadline: Option<u64>,
    resolved_at: Option<u64>,
    paid_amount: i128,
}
```

Persistent state:

- `cooperative_registry: Map<Address, BytesN<32>>` maps an approved cooperative settlement wallet to its `org_ref`.
- `batches: Map<u64, Batch>` stores each batch.
- `claimed: Map<BytesN<32>, bool>` stores one-time claim markers.

Internal pool-level state:

- `reserved_liability: i128` is the total unpaid liability reserved for `Active`, `Proposed`, `Disputed`, and `Triggered` batches.
- `next_batch_id: u64` starts at 1 and increments on each successful `create_batch`.

Constants:

- `MAX_BATCH_SIZE = 2_000` enrollments.
- `MAX_PROOF_DEPTH = 32`.
- `USDC_DECIMALS = 7`.
- `ORACLE_SIGNER_COUNT = 3`, `ORACLE_THRESHOLD = 2`.
- `CHALLENGE_WINDOW_SECS = 48 hours`, `MANUAL_FALLBACK_GRACE_SECS = 7 days`.

Storage rules:

- Config, `reserved_liability`, and `next_batch_id` are instance storage.
- Batches are persistent storage keyed by `batch_id: u64`.
- Cooperative registry and claim markers are persistent storage.
- An admin can register or remove a cooperative for future batches. Removal does not affect active batches.
- Extend storage TTL on every read or write that touches persistent data. The implementation extends to 120 days and refreshes after 30 days (5-second ledger estimate).
- Never put unbounded lists in one storage value. Enrollment data stays off chain as a Merkle tree.

### 5.4 Contract methods

| Method | Caller | Main checks | Result |
| --- | --- | --- | --- |
| `__constructor(config)` | Admin (`config.admin` must authorize) | Runs atomically at deployment; auth; signer count is 3; threshold is 2; signers are distinct and nonzero; window is 48 hours; grace is 7 days; `open_proposals == 0`; not paused; USDC has 7 decimals | Stores config, sets reserved liability to 0, sets next batch ID to 1; failed deploy leaves no partial contract |
| `pause_enrollment(flag)` | Pause guardian | Auth | Blocks new batch creation only |
| `register_cooperative(address, org_ref, active)` | Admin multisig | Auth; address is a Stellar account; `org_ref` is not zero | Adds or removes a cooperative for future batches |
| `rotate_oracle_signers(new_keys, new_threshold)` | Admin multisig | Auth; `open_proposals == 0`; signer count is 3; threshold is 2; keys are distinct and nonzero | Updates signers for later batches |
| `deposit_capital(amount)` | Capital provider | Auth; amount > 0; token transfer succeeds | Adds free capital |
| `withdraw_free_capital(amount, to)` | Capital provider | Auth; amount > 0; `amount <= free_capital` | Sends only unreserved USDC |
| `create_batch(...)` | Registered cooperative wallet (`challenger`) | Auth on `challenger`; not paused; caller is registered with matching `org_ref`; labels are nonzero; `now < season_start_ts < season_end_ts < evaluation_ts`; threshold > 0; `enrollment_count > 0`; `enrollment_count <= MAX_BATCH_SIZE`; payout > 0; premium >= 0; premium transfer succeeds; `free_capital_before + premium >= payout * count` | Stores batch, reserves liability, emits event |
| `propose_observation(batch_id, rainfall, data_hash, observed_at, signatures)` | Anyone with two valid oracle signatures | Batch is `Active`; `now >= evaluation_ts`; `now <= evaluation_ts + manual_grace_secs`; each signature entry names a configured signer key and carries a valid Ed25519 signature; signer keys are distinct; `open_proposals + 1` is safe | Stores proposal; increments `open_proposals`; opens 48-hour challenge window |
| `challenge_observation(batch_id, challenger, reason_hash)` | Batch challenger or risk challenger (caller supplies `challenger`) | Auth on `challenger`; `challenger` is batch challenger or risk challenger; batch is `Proposed`; `now < challenge_deadline`; `reason_hash` is not zero | Marks `Disputed`; decrements `open_proposals`; emits reason hash |
| `finalize_batch(batch_id)` | Anyone | Batch is `Proposed`; `now >= challenge_deadline` | Sets `Triggered` if rainfall `< threshold`; else `Expired` and releases liability; decrements `open_proposals` |
| `resolve_batch(batch_id, triggered, evidence_hash)` | Admin multisig | Auth; `evidence_hash` is not zero; batch is `Disputed`, or `Active` and `now > evaluation_ts + manual_grace_secs` | Sets `Triggered` or `Expired`; releases liability if `Expired`; emits evidence hash |
| `claim(batch_id, wallet, proof)` | Anyone | Batch is `Triggered`; wallet is a Stellar account address, not a contract address; proof depth <= 32 and proof verifies; leaf not claimed; total paid stays within batch liability | Marks claimed before token transfer; decreases reserved liability; sends `payout_amount` USDC to wallet; emits event |

Notes:

- `finalize_batch` uses strict comparison: trigger when `rainfall_mm_x100 < threshold_mm_x100`.
- `resolve_batch` cannot change a batch that is already `Triggered` or `Expired`.
- `Expired` releases the batch liability. The premium stays in the pool and becomes free capital. `Triggered` keeps the unpaid liability reserved until claims are paid.
- The batch liability is computed on chain: `payout_amount * enrollment_count`. The caller cannot pass a different liability.
- `free_capital_before + premium` is checked before the liability is reserved. This lets the premium fund part or all of the cover.
- `claim` marks the leaf as claimed before the token transfer.
- `claim` does not accept an amount from the caller. The amount comes from the batch.
- No admin method can move funds to an arbitrary address. The only outbound paths are claims and free-capital withdrawal.
- `__constructor` requires `config.admin` auth to stop front-running at deployment; deployment and initialization are one transaction.
- `challenge_observation` takes a `challenger` address because Soroban must authorize a real caller address. It must be the batch challenger or the risk challenger.
- Stable error codes 1 through 24 keep their scaffold numbers. New errors: `InvalidAmount = 25`, `InvalidEvidence = 26`, `ChallengeWindowOpen = 27`, `LiabilityExceeded = 28`. `NotImplemented = 100` remains reserved.
- An invalid cryptographic oracle signature makes `ed25519_verify` trap and fails the transaction; structural signature errors (too few, duplicate signer, unauthorized signer) return `InvalidOracleSignatures`.

### 5.5 Contract invariants

- Reserved liability equals the unpaid liability of all `Active`, `Proposed`, `Disputed`, and `Triggered` batches.
- Free capital equals the pool USDC balance minus reserved liability.
- Batch liability equals `payout_amount * enrollment_count`.
- `create_batch` checks `free_capital_before + premium >= liability`. The premium can fund part or all of the cover.
- An `Expired` batch releases its liability. The premium stays in the pool as free capital.
- A `Triggered` batch keeps unpaid liability reserved until claims are paid.
- Total paid for a batch cannot exceed its liability.
- A leaf can be claimed once. The claim marker is written before the token transfer.
- The threshold trigger uses strict less-than.
- `open_proposals` counts batches in `Proposed`. It increments on proposal and decrements on challenge or finalization.
- Oracle rotation is allowed only when `open_proposals == 0`.

### 5.6 Payout list and Merkle proof

The off-chain API builds a payout tree for each batch:

- One leaf per enrollment. One batch cannot contain the same wallet twice.
- Leaf preimage: `0x00 || "SHAMBA_LEAF_V1" || batch_id_be_u64 || wallet_32_bytes || payout_amount_be_i128`.
- Leaf hash: `SHA-256(leaf preimage)`.
- Node hash: `SHA-256(0x01 || min(left, right) || max(left, right))`.
- The proof is the list of sibling hashes from leaf to root.
- Odd-node rule: duplicate the last node at that level. The duplicated node is its own sibling. This rule is fixed and shared by the tree builder and vectors.
- A single-leaf tree has an empty proof; its root equals the leaf hash.
- The root is stored on chain in `create_batch`.
- The contract recomputes the leaf from `batch_id`, the `wallet` argument, and the stored payout amount.
- The contract rejects a proof longer than 32 hashes.
- V1 accepts Stellar account addresses only. Smart-account or contract addresses are rejected.
- Fixed vectors live in `tests/fixtures/merkle-vectors.json`. Generate them with `pnpm vectors:generate` from `scripts/generate-test-vectors.ts`. TypeScript and Rust tests both verify the same fixture file.

The same test vectors must exist in Rust and TypeScript. A proof mismatch is a release blocker.

### 5.7 Oracle observation format

Three oracle signers are configured. Two distinct valid signatures are required.

Signed payload:

```
SHA-256(
  "SHAMBA_OBS_V1"
  || contract_id_32_bytes
  || batch_id_be_u64
  || rainfall_mm_x100_be_u32
  || data_hash_32_bytes
  || observed_at_be_u64
)
```

Rules:

- `data_hash` is the SHA-256 of the canonical observation record and raw data manifest.
- `observed_at` is the time the observation record was created, in UTC seconds. It is signed as part of the payload.
- Each signature entry is `OracleSignature { signer: BytesN<32>, signature: BytesN<64> }`. Each `signer` key must be in the configured signer set. Signer keys must be distinct. At least two entries are required, and at most three entries are accepted.
- The contract verifies every supplied signature against the observation payload hash. A cryptographically invalid signature traps the call. Unauthorized, duplicate, or too few signer entries return `InvalidOracleSignatures`.
- A proposal can be made when `now >= evaluation_ts` and `now <= evaluation_ts + manual_grace_secs`.
- The contract uses ledger time for `proposed_at` and the challenge deadline. It does not trust `observed_at` for timing.
- Only one proposal is accepted per batch. Rotation of oracle signers is blocked while any batch is `Proposed`.

### 5.8 On-chain events

Event topics use a `(event_name, EVENT_VERSION)` tuple with `EVENT_VERSION = 1`. Payloads are maps keyed by the listed field names and contain no PII. Events are emitted with `#[contractevent]`.

| Event | Payload |
| --- | --- |
| `batch_created` | `batch_id`, `org_ref`, `grid_ref`, `liability`, `merkle_root`, `evaluation_ts`, `threshold_mm_x100` |
| `capital_deposited` | `amount`, `free_capital` |
| `capital_withdrawn` | `amount`, `to`, `free_capital` |
| `cooperative_set` | `address`, `org_ref`, `active` |
| `observation_proposed` | `batch_id`, `rainfall_mm_x100`, `data_hash`, `challenge_deadline` |
| `observation_challenged` | `batch_id`, `reason_hash` |
| `batch_finalized` | `batch_id`, `status` |
| `batch_resolved` | `batch_id`, `status`, `evidence_hash` |
| `claim_paid` | `batch_id`, `wallet`, `amount`, `leaf_hash` |
| `oracle_rotated` | `signer_count`, `threshold` |
| `pause_changed` | `enrollment_paused` |

## 6. Off-chain data model

### 6.1 Conventions

- IDs: UUID v7 in PostgreSQL. On-chain batch IDs are `BIGINT` generated by the contract.
- Money: `BIGINT` USDC stroops. Never use `float`, `double`, or JavaScript `number` for money. Use `BigInt` or string in JSON.
- Rainfall: `INTEGER` hundredths of a millimeter.
- Time: `TIMESTAMPTZ` in PostgreSQL; UTC Unix seconds in the contract and APIs.
- Dates: input as local calendar dates with an IANA timezone. Store the resolved UTC timestamps and the timezone.
- PII: names and phone numbers are encrypted at the application layer. Phone lookup uses a keyed hash.
- Soft delete: only for draft farmers and draft batches. Active money records are never deleted.

### 6.2 Core tables

| Table | Key fields | Notes |
| --- | --- | --- |
| `organizations` | `id`, `name`, `country`, `region`, `settlement_address`, `status` | Cooperative buyer |
| `users` | `id`, `email`, `name`, `status` | Auth.js user |
| `org_members` | `user_id`, `org_id`, `role` | Roles: `org_admin`, `org_agent` |
| `farmers` | `id`, `org_id`, `external_ref`, `full_name_enc`, `phone_enc`, `phone_hash`, `lat`, `lon`, `grid_cell_id`, `status` | Unique `(org_id, external_ref)`; no unique phone constraint |
| `consents` | `id`, `farmer_id`, `version`, `language`, `captured_by`, `captured_at`, `method` | One current consent per farmer per version |
| `farmer_payout_accounts` | `id`, `farmer_id`, `stellar_address`, `provider`, `status`, `verified_at`, `replaced_at` | Current address and history; only one active row per farmer |
| `cover_batches` | `id`, `org_id`, `onchain_batch_id`, `season_name`, `grid_cell_id`, `timezone`, `season_start_ts`, `season_end_ts`, `evaluation_ts`, `threshold_mm_x100`, `payout_amount_stroops`, `premium_stroops`, `total_liability_stroops`, `merkle_root`, `status`, `tx_hash` | `draft`, `pending_chain`, `active`, `trigger_proposed`, `disputed`, `triggered`, `expired`, `chain_failed` |
| `enrollments` | `id`, `batch_id`, `farmer_id`, `payout_address`, `leaf_hash`, `leaf_index`, `merkle_proof`, `status` | Immutable after batch registration; unique `(batch_id, farmer_id)` and `(batch_id, payout_address)` |
| `weather_observations` | `id`, `batch_id`, `role`, `source`, `grid_cell_id`, `season_start`, `season_end`, `rainfall_mm_x100`, `expected_days`, `observed_days`, `raw_uri`, `raw_sha256`, `dataset_version`, `computed_at` | `role` is `primary` or `check`; missing days block automatic proposal |
| `oracle_proposals` | `id`, `batch_id`, `rainfall_mm_x100`, `data_hash`, `observed_at`, `signatures`, `tx_hash`, `proposed_at`, `challenge_deadline`, `status` | Mirrors chain proposal; only one live proposal per batch |
| `batch_resolutions` | `id`, `batch_id`, `outcome`, `method`, `evidence_hash`, `resolved_by`, `tx_hash`, `created_at` | `oracle_finalized`, `admin_dispute`, `admin_fallback` |
| `claims` | `id`, `batch_id`, `enrollment_id`, `wallet`, `amount_stroops`, `status`, `attempts`, `tx_hash`, `paid_at`, `failure_code` | Unique `enrollment_id`; chain sync is source of truth |
| `cashout_requests` | `id`, `claim_id`, `provider`, `external_id`, `status`, `amount_local`, `currency`, `failure_code`, `updated_at` | `pending`, `paid`, `failed`, `reversed` |
| `chain_transactions` | `id`, `kind`, `entity_id`, `idempotency_key`, `tx_hash`, `status`, `error`, `created_at` | Unique `idempotency_key`; no signed XDR stored |
| `chain_cursor` | `network`, `contract_id`, `last_ledger`, `last_event_cursor`, `updated_at` | Resumable event sync |
| `audit_log` | `id`, `actor_type`, `actor_id`, `org_id`, `action`, `entity_type`, `entity_id`, `metadata`, `created_at` | Metadata must exclude PII |
| `daily_reconciliations` | `id`, `date`, `chain_balance`, `chain_reserved`, `db_paid`, `db_pending`, `difference`, `status` | One row per run; alerts on non-zero unexplained difference |

### 6.3 Important relationships

- One organization has many farmers, batches, and members.
- One batch has many enrollments. Each enrollment points to one farmer and one payout address snapshot.
- One batch has one current oracle proposal and one resolution.
- One enrollment has zero or one claim. One claim has zero or one cash-out request.
- Draft batches may be edited. Once `pending_chain`, the payout list and rules are frozen.

### 6.4 PII and encryption

- `full_name_enc` and `phone_enc` use application-layer encryption with a key ring held in a secret manager. The worker's hourly `reencrypt-pii` job moves old key versions to the active version in idempotent batches.
- `phone_hash` uses a keyed hash for duplicate detection only. Do not use plain SHA-256 on phone numbers.
- Read access audit rows (`farmers.listed`) keep 90 days of history; maintenance deletes older rows. Write audit records stay append-only.
- Logs never include names, phone numbers, full payout addresses, or signed transactions.
- API responses show masked phone numbers by default. Full values need an explicit permission.
- CSV uploads are parsed as data only. Do not execute formulas or render untrusted content as HTML.

## 7. Main flows

### 7.1 Create a batch

1. Cooperative staff uploads farmers or selects existing farmers.
2. API validates coordinates, consent, payout address, duplicates, and grid cell.
3. API calculates the payout list and Merkle root in a database transaction.
4. API checks off-chain estimate of free capacity from the last synced chain state. The contract is the final check.
5. API builds the `create_batch` Soroban transaction with premium.
6. Cooperative wallet signs the transaction. The API submits it and stores the hash.
7. Chain sync sees `batch_created`, sets `onchain_batch_id`, and marks the batch `active`.
8. If submission fails, the batch moves to `chain_failed`. No money moves. Operations can retry or cancel.

### 7.2 Weather proposal and finalization

1. A scheduled job wakes after `evaluation_ts`.
2. The weather adapter fetches CHIRPS daily data for every day in the season. It stores a raw snapshot and SHA-256.
3. The worker fetches the independent check source and computes its rainfall total.
4. The worker checks day coverage. Missing days stop the automatic path.
5. The worker compares both totals:
   - both below threshold: propose trigger;
   - both at or above threshold: propose no trigger;
   - disagreement or near-threshold result: do not propose. Send to operations review.
6. The worker builds the canonical observation and collects two of three oracle signatures.
7. It submits `propose_observation` and stores the tx hash.
8. Chain sync records `trigger_proposed` and the challenge deadline.
9. After 48 hours with no challenge, anyone calls `finalize_batch`.
10. Chain sync records `triggered` or `expired`.
11. If challenged, admin multisig calls `resolve_batch` with evidence.
12. If no proposal arrives before `evaluation_ts + 7 days`, admin multisig may call `resolve_batch`.

### 7.3 Claim and cash-out

1. Chain sync marks a triggered batch and loads all enrollments.
2. The claim keeper selects unpaid enrollments and creates `claims` rows.
3. For each claim, it simulates `claim`, signs with the keeper account, and submits.
4. If the transaction fails, it records the error and retries with backoff. After the retry cap, it opens an exception.
5. Chain sync sees `claim_paid` and marks the claim paid.
6. The cash-out worker creates a request with the anchor partner for paid claims.
7. The anchor sends mobile money and returns a status. The worker records paid, failed, or reversed.
8. Failed or reversed cash-outs go to the operations queue. The on-chain payout remains recorded.

### 7.4 Manual resolution

Manual resolution is an exception path. It is not a normal flow.

- It needs a signed admin multisig transaction.
- It needs an evidence hash that points to a stored snapshot and a public reason.
- It works only for `Disputed` batches or `Active` batches past the fallback grace.
- It cannot edit rules, wallets, or payout amounts.
- Every call is logged and published.

## 8. API and worker design

### 8.1 API surface

All endpoints return JSON. Money values are strings. Dates are ISO 8601 UTC.

| Area | Endpoints |
| --- | --- |
| Auth | Auth.js routes; session endpoint |
| Organizations | `GET/POST /api/orgs`, `GET/PATCH /api/orgs/:id` |
| Farmers | `GET/POST /api/farmers`, `POST /api/farmers/import`, `GET/PATCH /api/farmers/:id` |
| Batches | `POST /api/batches`, `GET /api/batches`, `GET /api/batches/:id`, `DELETE /api/batches/:id` (local draft only), `POST /api/batches/:id/prepare`, `POST /api/batches/:id/confirm` |
| Challenges | `POST /api/batches/:id/challenge/prepare`, `POST /api/batches/:id/challenge/confirm` |
| Disputes and fallback | `POST /api/batches/:id/resolve/prepare`, `POST /api/batches/:id/resolve/confirm` |
| Claims and cash-out | `GET /api/batches/:id/payouts`, `GET /api/claims/:id`, `POST /api/claims/:id/retry` |
| Operations | `GET /api/ops/health`, `GET /api/ops/exceptions`, `GET /api/ops/reconciliation` |
| Public | `GET /api/public/summary`, `GET /api/public/batches` |

Rules:

- API never signs cooperative or admin transactions. It returns unsigned XDR for a wallet to sign.
- API validates session, org scope, and role on every request.
- `POST` endpoints that change money state require an `Idempotency-Key` header.
- API never accepts an asset issuer, contract address, or payout amount from the client for an existing batch.
- Errors have a stable code, a plain message, and a request ID.

### 8.2 Workers and jobs

| Job | Trigger | Idempotency key | Output |
| --- | --- | --- | --- |
| `weather-evaluate` | Scheduled after `evaluation_ts` | `weather:{batch_id}:{evaluation_ts}` | Stored observations or exception |
| `oracle-propose` | After weather validation | `proposal:{batch_id}` | On-chain proposal |
| `chain-sync` | Every 10 seconds | Cursor based | DB mirrors of events |
| `finalize-ready` | Every minute | `finalize:{batch_id}` | Finalize transaction |
| `claim-keeper` | After triggered event | `claim:{enrollment_id}` | Claim transaction |
| `cashout-submit` | After claim paid | `cashout:{claim_id}` | Anchor request |
| `cashout-poll` | Every 5 minutes | `cashout-poll:{batch_id}` | Updated cash-out status |
| `reconcile` | Every hour | `reconcile:{hour}` | Reconciliation row and alert |
| `alert-unresolved` | Every hour | `alert:{batch_id}:{state}` | Ops alert |

Rules:

- Claim jobs use `SELECT ... FOR UPDATE SKIP LOCKED` or `pg-boss` locking to avoid double work.
- Before submitting a claim, check both the database and the chain for an existing claim marker.
- Store the transaction hash before waiting for confirmation. Recover from chain events if the process dies.
- Do not retry a transaction blindly after an ambiguous network error. Re-simulate first.
- Every job has a timeout and a capped retry count.

### 8.3 Chain sync

- Use Stellar RPC `getEvents` filtered by the `CoverPool` contract ID.
- Store the last ledger and event cursor after each processed page.
- Process events idempotently. A repeated event must not create a second claim or cash-out.
- Treat on-chain state as the source of truth for:
  - batch status;
  - paid amount;
  - claim markers;
  - pool balance and free capital.
- On mismatch, stop cash-out creation for the affected batch and alert operations.

## 9. External integrations

### 9.1 Weather data

Adapters implement one interface:

```text
WeatherProvider.getSeasonalRainfall({
  gridCell,
  startDate,
  endDate,
  timezone
}) -> {
  source,
  datasetVersion,
  dailyMmX100[],
  expectedDays,
  observedDays,
  rawUri,
  rawSha256,
  computedAt
}
```

Rules:

- Primary adapter: CHIRPS daily rainfall at 0.05 degrees.
- Check adapter: NASA POWER daily precipitation or another approved independent source.
- Store the exact raw payload or tile that produced the result. If a point API is used, store the JSON response and the query parameters.
- If the source revises data, a new evaluation must use a new batch. Never silently change a prior snapshot.
- The pilot must confirm data license, access path, latency, and timezone handling before mainnet.
- The weather adapter does not run inside a transaction. Store the result first, then use it.
- No source call at claim time. Payouts use the stored, signed observation.

### 9.2 Oracle signers

- Three signers are separate organizations or separate key custodians.
- ShambaShield can operate one signer. The others must be independent, for example the weather data provider and an independent reviewer.
- Each signer exposes a small signing endpoint or uses a KMS key. It signs only after checking the observation hash and batch data.
- Private keys never reach the web, API, worker database, or repository.
- A signer refuses to sign if:
  - day coverage is incomplete;
  - the primary and check sources disagree beyond policy;
  - the batch is not `Active`;
  - the evaluation time has not passed;
  - the proposal hash does not match the supplied data.

### 9.3 Anchor or wallet partner

- The pilot uses one partner with a Stellar wallet and mobile-money cash-out.
- ShambaShield stores a partner reference and public Stellar address. It does not store private keys.
- The partner can be a custodial wallet provider. In that case, the partner signs cash-out transfers under its own license.
- If the farmer uses a self-custody wallet, cash-out is farmer-initiated. The platform records the on-chain payout only.
- The adapter must support:
  - create cash-out request;
  - query status;
  - receive signed webhook or poll result;
  - report reversal.
- All webhook payloads are verified with a shared secret or signature. Reject old timestamps.

## 10. Security and threat model

| Asset | Threat | Control |
| --- | --- | --- |
| Pool USDC | Admin drain | No arbitrary withdrawal; reserved-liability accounting; multisig |
| Pool USDC | Fake claim | Merkle root, batch ID in leaf, one-time marker, contract checks |
| Pool USDC | Double payout | Claim marker set before transfer; chain sync reconciliation |
| Pool USDC | Replay across batches | `batch_id` in leaf and observation payload |
| Oracle result | Key theft | 2-of-3 signers, separate custody, domain-separated signatures, 48-hour challenge |
| Oracle result | Wrong data | Two sources, coverage check, snapshot hash, public evidence |
| Admin action | Multisig abuse | Independent key holders, public events, limited powers, no upgrade |
| Farmer PII | Leak | Off-chain only, app encryption, redaction, RBAC, audit log |
| Payout address | Tampering | Snapshot at enrollment, preview, unique wallet per batch, no edits after submission |
| API | Unauthorized access | Auth.js session, org scope, roles, rate limits |
| CSV import | Injection or bad data | Parse as data, strict schema, row limits, no formula execution |
| Secrets | Leak | Secret manager, no keys in repo, log filters |
| Jobs | Double execution | Idempotency keys, row locks, chain checks before submit |
| Anchor | Fake webhook | Signature verification, timestamp window, replay protection |
| Dependencies | Supply chain | Lockfiles, minimal packages, automated audit before release |

Additional rules:

- Use checked arithmetic for all money and rainfall math.
- Use `require_auth` on every state-changing entry point.
- Do not pause claims or finalization. The pause guardian only blocks new batches.
- Do not add an admin sweep for unclaimed payouts.
- Require an independent audit before mainnet. The audit covers the contract, deployment scripts, key roles, and claim flow.

## 11. Deployment and environments

| Environment | Chain | Money | Data | Keys |
| --- | --- | --- | --- | --- |
| Local | Stellar Testnet or local standalone | Test USDC | Synthetic | Local test keys only |
| Preview | Stellar Testnet | Test USDC | Synthetic or anonymized | Separate test keys |
| Pilot | Stellar Mainnet | Real USDC | Real farmer data | KMS, multisig, named custodians |

Rules:

- Never use mainnet keys in local, preview, or test environments.
- Use separate USDC issuers and contracts per network.
- Deploy contracts with a script that prints the contract ID and hashes. Store the deployment record in the repo.
- Do not upgrade the contract. Deploy a new season contract after an audit.
- Back up PostgreSQL daily. Store weather snapshots with object versioning.
- Run a tabletop incident drill before mainnet:
  - oracle outage;
  - challenged trigger;
  - failed anchor;
  - wrong wallet address;
  - chain sync outage;
  - multisig key loss.

## 12. Testing strategy

- **Contract unit tests (implemented for the first slice):** constructor validation and auth; deposit and free-capital withdrawal; reserved-liability accounting; premium funding; batch validation and pause behavior; strict threshold; challenge deadline boundaries; dispute and fallback resolution; duplicate finalize; duplicate claim; invalid proof; proof depth; contract-address wallet; oracle threshold, distinct signers, invalid signatures, and signer rotation; permissionless finalize and claim; total-paid cap. Tests run natively in Rust and are not a substitute for Wasm deployment checks or an audit.
- **Property tests:** total paid never exceeds liability; free capital never goes negative; every valid leaf can claim once; invalid leaf cannot claim; proof depth bound. Some invariants are covered by focused unit tests, not a standalone fuzz suite.
- **Cross-language vectors (implemented):** TypeScript and Rust Merkle leaves and proofs match the fixed vectors in `tests/fixtures/merkle-vectors.json`.
- **Integration tests:** API with PostgreSQL; worker with test Stellar network; chain sync replay; job crash between submit and confirm.
- **End-to-end tests:** one cooperative, one batch, trigger and no-trigger, claims, cash-out mock, manual challenge.
- **Failure tests:** missing weather day, source disagreement, RPC timeout, anchor failure, webhook replay, database outage during claim.
- **Audit prep:** threat model, access control matrix, deployment checklist, key ceremony record.

## 13. Hard questions

### 13.1 What would break?

- **CHIRPS access or latency.** The worker may not get daily files in time. The pilot must prove the access path. Keep stored snapshots and a manual fallback.
- **Spatial mismatch.** CHIRPS at 0.05 degrees and NASA POWER at about 0.5 degrees can disagree. The check is a guard, not a second trigger. Escalate near the threshold.
- **Oracle key custody.** Three signers are only useful if they are truly independent. If two keys sit in one KMS account, the threshold is cosmetic.
- **On-chain claim throughput.** One claim per transaction is simple but slow at large scale. The pilot cap is 500 farmers. Measure confirmation time before scaling.
- **Contract immutability.** A bug cannot be patched in place. Stop new batches, use the manual path if safe, and deploy a fixed contract for the next season. Audit first.
- **Admin multisig.** If key holders are unavailable, disputes and missing-data cases stall. Name backups and test recovery.
- **Liability accounting.** The contract must separate free capital from reserved liability. A mismatch can block withdrawals or leave claims unpaid.
- **Anchor dependency.** One anchor can fail or reverse payments. Keep a failed cash-out queue and a second partner option.
- **Premium collection.** A cooperative may pay premium but fail to register the batch. Use one transaction or a clear refund path.
- **PII handling.** Phone numbers are needed for cash-out. Encryption and access control must work from day one.
- **Legal structure.** A technical payout rule does not make the product legal. Partner and counsel are launch gates.

### 13.2 What edge cases are we missing?

- A proposal uses a data hash that does not match the stored snapshot. The signer must reject it. The contract cannot see the raw data.
- A proposal is made at the exact fallback deadline. Use ledger time and a strict boundary. Late proposals go to manual resolution.
- A challenge is made just before the deadline and the admin never resolves. The batch stays `Disputed`; no payout. Alert and escalation runbook needed.
- A batch has two farmers with the same wallet. Reject at import and in the DB.
- A wallet is a contract address or a smart account. Reject in v1 with a clear error.
- A payout address is frozen by the USDC issuer. The claim transaction may fail or the funds may be unusable. Detect and escalate.
- The keeper has no XLM. Claims stop. Allow any other keeper account and alert on low balance.
- The same event is delivered twice by chain sync. Idempotent upserts only.
- A cash-out webhook arrives before the claim is marked paid. Deduplicate by claim ID and verify signature.
- A mobile-money payout is reversed after being marked paid. Record reversal; do not re-run the claim.
- Data revision changes the historical total after a snapshot. Never recompute an existing batch.
- A farmer changes payout address after batch creation. The batch uses the old snapshot. Record the change for future batches only.
- A farmer is added to two overlapping batches. Reject in application and DB.
- The contract is deployed with the wrong USDC issuer. Deployment script must verify issuer and decimals before funding.
- The admin multisig rotates oracle keys while a proposal is open. Contract rejects rotation while any batch is `Proposed`.
- A batch has a threshold of zero or payout of zero. Reject at validation.
- A timestamp uses local midnight without conversion. Store UTC and the timezone. Test DST and year boundaries.
- A partial weather day is present. Treat as missing. Do not use a partial day.
- A claim proof is valid but the DB has no matching enrollment. Chain sync can still pay; reconcile and flag the unknown enrollment.

### 13.3 What is overengineered?

- A custom indexer instead of Stellar RPC events.
- A validator or oracle network with staking.
- An on-chain dispute court with juror voting.
- Upgradeable proxy contracts with a timelock before the pilot.
- A multi-asset pool with price oracles.
- A custom wallet or key recovery product.
- A Python data service plus a TypeScript worker before the weather adapter needs it.
- A separate queue service, Redis, Kafka, or Kubernetes.
- Real-time weather streaming.
- Multi-peril, tiered payout, or actuarial pricing in the first season.
- A native app, SMS gateway, and multi-language CMS before the payout loop works.
- On-chain identity, credit, or farmer profiles.
- Storing signed transactions or private data on chain.

Keep the pilot small. Add complexity only when a real pilot failure requires it.
