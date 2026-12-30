# Runbook: Wrong wallet

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

A farmer payout address is wrong, frozen, or belongs to another person.

## Steps

1. Stop the claim for the affected enrollment if it has not been submitted.
2. Check the wallet snapshot stored in the enrollment. A batch never uses a later wallet change.
3. If the claim is not paid, correct the payout wallet only for a future batch. An active batch payout list is frozen.
4. If the claim is paid to the wrong wallet, record an operations exception and contact the wallet owner and cooperative.
5. If the USDC issuer froze the address, contact the issuer and record the case.
6. Escalate to the admin multisig only if the batch rules allow a legal or dispute process. Do not edit the payout list on chain.
7. Tell the farmer and cooperative what is known and what is not known.

## Do not

- Do not ask the keeper to claim with a different wallet.
- Do not edit the Merkle root of an active batch.
- Do not promise recovery of funds sent to an address that the farmer or agent supplied by mistake.
