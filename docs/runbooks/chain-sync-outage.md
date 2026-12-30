# Runbook: Chain sync outage

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

Chain sync stops, events are delayed, or reconciliation shows a difference.

## Steps

1. Check the Stellar RPC status and the worker logs.
2. Keep the last saved cursor. Do not reset it without a chain check.
3. Stop cash-out creation for affected batches until sync catches up.
4. Resume sync from the last cursor. Process events idempotently.
5. Run reconciliation again and compare chain and database values.
6. If a claim is paid on chain but missing in the database, let chain sync recover it. Do not submit a second claim.
7. If the difference remains, open an operations exception and alert the team.
8. Record the outage window and cause.

## Do not

- Do not bypass chain state with a manual database edit.
- Do not mark a payout confirmed before the chain confirms it.
