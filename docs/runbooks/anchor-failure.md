# Runbook: Anchor failure

**Status:** Draft. Test this runbook before Mainnet.

## Trigger

Cash-out requests fail, time out, or are reversed by the anchor partner.

## Steps

1. Confirm the on-chain claim is paid. Keep the claim record. Do not run the claim again.
2. Read the anchor error code and status from the cash-out record.
3. Retry only if the anchor confirms that no transfer was sent.
4. If the anchor is down, pause new cash-out submissions and keep the queue.
5. Use the second partner path if it is available.
6. For a reversal, record the reversal status and open an operations exception.
7. Tell the cooperative and affected farmers what is happening.
8. Record the incident and root cause.

## Do not

- Do not reuse a claim for a second cash-out.
- Do not hide a failed cash-out behind a paid status.
- Do not ask the keeper to send a second on-chain payout.
