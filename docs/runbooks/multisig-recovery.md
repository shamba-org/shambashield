# Runbook: Multisig recovery

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

An admin multisig key is lost, unavailable, or compromised.

## Steps

1. Confirm which key holder is affected. Do not share secret material in chat or email.
2. If one key is lost, the remaining two keys can still reach the 2-of-3 threshold. Rotate to a new signer set.
3. If a key may be stolen, pause new batch creation with the pause guardian and plan a signer rotation.
4. Check all pending proposals. Oracle rotation requires zero open proposals.
5. Record the new signer public keys and custody holders in the key ceremony record.
6. Test the new multisig with a small Testnet transaction before Mainnet.
7. Tell the risk partner and cooperative about any delay.

## Do not

- Do not move the pool with a quick workaround.
- Do not store seeds, private keys, or recovery phrases in the repository, database, or chat.
- Do not deploy a replacement contract until the incident is understood and reviewed.
