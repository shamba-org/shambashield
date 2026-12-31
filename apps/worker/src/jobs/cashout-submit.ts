import { idempotencyKey } from "../lib/jobs.ts";
import type { AnchorAdapter } from "../payouts/anchor-adapter.ts";
import type { CashoutStore } from "../payouts/cashout-store.ts";

export function cashoutSubmitKey(claimId: string): string {
  return idempotencyKey("cashout", claimId);
}

export interface CashoutSubmitDeps {
  store: CashoutStore;
  adapter: AnchorAdapter;
  claimId: string;
}

export type CashoutSubmitResult =
  | { action: "created"; externalId: string; status: "pending" | "paid" | "failed" }
  | { action: "already-submitted"; externalId: string | null; status: string }
  | { action: "failed"; failureCode: string }
  | { action: "skipped"; reason: "unknown-claim" | "claim-not-confirmed" };

export type CashoutSubmitErrorCode = "ADAPTER_FAILED";

export class CashoutSubmitError extends Error {
  readonly code: CashoutSubmitErrorCode;

  constructor(code: CashoutSubmitErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "CashoutSubmitError";
    this.code = code;
  }
}

/**
 * Create one anchor cash-out request after a confirmed on-chain claim.
 * Reruns return the stored row instead of calling the anchor twice.
 * Failed rows and pending rows without an anchor ID retry safely.
 */
export async function runCashoutSubmit(deps: CashoutSubmitDeps): Promise<CashoutSubmitResult> {
  const claim = await deps.store.loadCashoutClaim(deps.claimId);
  if (!claim) {
    return { action: "skipped", reason: "unknown-claim" };
  }
  if (claim.claimStatus !== "confirmed") {
    return { action: "skipped", reason: "claim-not-confirmed" };
  }

  const existing = await deps.store.loadCashoutByClaim(deps.claimId);
  if (existing && !isRetryable(existing)) {
    return {
      action: "already-submitted",
      externalId: existing.externalId,
      status: existing.status,
    };
  }

  await deps.store.saveCashoutPending(deps.claimId, deps.adapter.provider);
  let created;
  try {
    created = await deps.adapter.createCashout({
      claimId: claim.claimId,
      wallet: claim.wallet,
      amountStroops: claim.amountStroops,
      phoneHash: claim.phoneHash,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CashoutSubmitError(
      "ADAPTER_FAILED",
      `cash-out for claim ${deps.claimId} failed: ${detail}`,
      { cause: error },
    );
  }
  if (created.status === "reversed") {
    throw new CashoutSubmitError(
      "ADAPTER_FAILED",
      `cash-out for claim ${deps.claimId} was created with a reversed status.`,
    );
  }
  if (created.status === "failed") {
    await deps.store.saveCashoutResult({
      claimId: deps.claimId,
      externalId: created.externalId,
      status: "failed",
      failureCode: "ANCHOR_DECLINED",
    });
    return { action: "failed", failureCode: "ANCHOR_DECLINED" };
  }
  await deps.store.saveCashoutResult({
    claimId: deps.claimId,
    externalId: created.externalId,
    status: created.status,
  });
  return { action: "created", externalId: created.externalId, status: created.status };
}

function isRetryable(row: { status: string; externalId: string | null }): boolean {
  return row.status === "failed" || (row.status === "pending" && row.externalId === null);
}
