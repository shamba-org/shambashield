# Runbook: Oracle outage

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

No valid proposal arrives before `evaluation_ts + 7 days`.

## Steps

1. Check the weather worker logs for provider errors, missing days, or source disagreement.
2. Confirm that no proposal exists on chain for the batch.
3. Check that at least two oracle signer services are online and can sign.
4. If the cause is a provider outage, keep the batch `Active` and wait for data.
5. If the fallback grace period has passed, collect evidence and ask the admin multisig to call `resolve_batch`.
6. Store the evidence hash and public reason.
7. Tell the cooperative what happens next. Do not promise a result before it is final.
8. Record the incident and the resolution in the audit log.

## Do not

- Do not edit a stored weather snapshot.
- Do not ask one signer to sign a different value.
- Do not resolve a batch without evidence.
