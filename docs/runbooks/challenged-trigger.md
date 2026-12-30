# Runbook: Challenged trigger

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

A batch moves to `Disputed` during the 48-hour challenge window.

## Steps

1. Read the challenge reason hash and the proposed observation.
2. Check the stored primary and check weather snapshots and their SHA-256 hashes.
3. Check day coverage for the full season.
4. Check the oracle signatures and signer keys.
5. Publish the evidence review to the risk challenger and cooperative.
6. If the proposal is correct, ask the admin multisig to call `resolve_batch` with `triggered = true` or `false` as the data shows.
7. If the proposal is wrong, keep the batch `Disputed`, preserve evidence, and plan a manual resolution with the admin multisig.
8. Record the decision, evidence hash, and signer identities in the audit log.

## Do not

- Do not change the threshold, wallets, or payout amounts.
- Do not claim a payout is final before `resolve_batch` is confirmed on chain.
- Do not let one person resolve a dispute alone. The admin rule is a 2-of-3 multisig.
