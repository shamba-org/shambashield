import { idempotencyKey } from "../lib/jobs.ts";
import type { AnchorAdapter } from "../payouts/anchor-adapter.ts";
import type { CashoutStore } from "../payouts/cashout-store.ts";

export function cashoutPollKey(batchId: string): string {
  return idempotencyKey("cashout-poll", batchId);
}

export interface CashoutPollDeps {
  store: CashoutStore;
  adapter: AnchorAdapter;
  batchId: string;
  limit?: number;
}

export type CashoutPollResult =
  | { action: "polled"; checked: number; updated: number; skipped: number; errors: number }
  | { action: "idle" };

const DEFAULT_LIMIT = 25;

/**
 * Poll pending cash-outs for one batch and store the anchor status.
 * Rows without an anchor ID stay for the submit retry; one failing
 * lookup never blocks the rest.
 */
export async function runCashoutPoll(deps: CashoutPollDeps): Promise<CashoutPollResult> {
  const limit = deps.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("limit must be at least 1.");
  }

  const rows = await deps.store.loadPendingCashouts(deps.batchId, limit);
  if (rows.length === 0) {
    return { action: "idle" };
  }

  let checked = 0;
  let updated = 0;
  let skipped = 0;
  let errors = 0;
  for (const row of rows) {
    if (!row.externalId) {
      skipped += 1;
      continue;
    }
    let status;
    try {
      status = await deps.adapter.getCashoutStatus(row.externalId);
    } catch {
      errors += 1;
      continue;
    }
    checked += 1;
    if (status.status === "pending") {
      continue;
    }
    if (status.status === "reversed") {
      if (await deps.store.recordCashoutReversal(row.claimId)) {
        updated += 1;
      }
      continue;
    }
    const changed = await deps.store.updateCashoutStatus({
      claimId: row.claimId,
      externalId: status.externalId,
      status: status.status,
    });
    if (changed) {
      updated += 1;
    }
  }
  return { action: "polled", checked, updated, skipped, errors };
}

export interface CashoutReversalDeps {
  store: Pick<CashoutStore, "recordCashoutReversal">;
  claimId: string;
}

/**
 * Record an anchor reversal. The cash-out moves to reversed and the
 * confirmed claim stays untouched, so the payout is never reused.
 */
export async function recordCashoutReversal(deps: CashoutReversalDeps): Promise<boolean> {
  return deps.store.recordCashoutReversal(deps.claimId);
}
