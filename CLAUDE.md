# CLAUDE.md

@AGENTS.md

Read `AGENTS.md` first and follow it in full. This file adds the working rules for Claude-style coding agents on ShambaShield.

## Read order

1. `AGENTS.md`
2. `ARCHITECTURE_ESSENTIALS.md`
3. `PRD.md`
4. `ARCHITECTURE.md`
5. `project_structure.md`

If two documents conflict, stop and ask. Do not guess.

## Current state

The repository has a local cooperative slice and a Phase 0 Testnet proof deployment. Shared Merkle helpers, fixed vectors, `CoverPool` contract logic, API, worker jobs, auth, wallet signing, and web screens are implemented and tested locally. `CoverPool` is deployed and initialized on Testnet at `CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX`, and two proof batches were registered and resolved through the API. The Phase 0 proof completed with one triggered batch, one expired batch, 5 confirmed Testnet claims, 5 fake-anchor cash-outs, and a matched reconciliation; see `docs/phase-0-proof.md`. Mainnet is not deployed, the contract is not audited, and no real-money payout has occurred. Do not describe a stub or an unconfirmed step as working.

## Mandatory limits

- No private keys, seeds, tokens, or secrets in the repository, logs, or chat.
- No Stellar Mainnet signing, submission, or deployment unless the user explicitly asks for that exact action.
- No push, pull request, deploy, or publish unless the user asks.
- No farmer PII on chain. No real farmer data in tests or fixtures.
- No floating point for money or rainfall. Use USDC stroops and `mm_x100`.
- No change to trigger math, payout rules, custody, admin powers, Merkle format, or contract state without approval.
- No token, DAO, bridge, second chain, second stablecoin, or new external service without approval.
- No contract upgrade function. The contract is immutable in v1.
- No admin method that can block valid claims or withdraw reserved funds.
- Never weaken or skip a failing test to make a check pass.
- Never report a payout as paid before final on-chain confirmation.
- Never invent a transaction hash, contract ID, test result, or partner integration.

## Before editing

- State a short plan for any task that touches more than one file.
- Find the exact requirement in the docs first.
- Check for an existing helper before writing a new one.
- Keep changes small. Do not refactor unrelated code.
- If the task needs a decision from the "Stop and ask" list in `AGENTS.md`, ask first.

## Code rules

- Use integer money and rainfall units. Use `BigInt` or decimal strings for money in TypeScript.
- Contract changes need tests for auth, state, money, and failure paths.
- Merkle and oracle formats must match across Rust and TypeScript. Use shared test vectors.
- API returns unsigned XDR for cooperative and admin actions. It does not sign them.
- Worker jobs are idempotent. Check chain and database state before a retry.
- Chain state is the source of truth for batch state, claims, and pool balance.
- Web calls the API only. It never imports the database or signing code.
- Database migrations are append-only. Never edit an applied migration.
- Use Zod for input validation. Use database transactions for money-state changes.
- Keep `packages/shared` pure and browser-safe.
- Add a dependency only when needed. Prefer the existing stack.
- Use the pinned Stellar versions: Protocol 30 "Bell", Stellar CLI `30.0.1`, `soroban-sdk` `30.0.0`, `@stellar/stellar-sdk` `17.4.0`, Node.js `24.22.1`, pnpm `12.31.0`, Rust `1.101.0`.

## Checks

Use the real scripts in `package.json`. Run the smallest check that covers the change. Do not run broad browser or Mainnet tests unless the task needs them.

Expected commands when code exists:

```bash
pnpm lint
pnpm typecheck
pnpm test
cargo fmt --check --manifest-path packages/contracts/Cargo.toml
cargo clippy --manifest-path packages/contracts/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path packages/contracts/Cargo.toml
```

If a command is missing or cannot run, say so. Do not claim it passed.

## Final answer

Report:

- What changed.
- What you checked and the result.
- What you did not check.
- Any blocker or decision needed.

Then answer the three hard questions:

1. What would break?
2. What edge cases are we missing?
3. What is overengineered?

Be brief. Use plain English. Do not hide an unhandled edge case.
