import type { CoverPoolClient } from "@shambashield/stellar";
import { idempotencyKey } from "../lib/jobs.ts";
import type { ReconcileStore } from "../chain/reconcile-store.ts";

export function reconcileKey(hour: string): string {
  return idempotencyKey("reconcile", hour);
}

export interface ReconcileDeps {
  store: ReconcileStore;
  client: Pick<CoverPoolClient, "getPoolState" | "getBatch">;
  /** Cap on batches scanned per run. Pilot scale is tens of batches. */
  maxBatches?: number;
  now?: () => Date;
}

export interface ReconcileResult {
  action: "reconciled";
  date: string;
  chainBalance: bigint;
  chainReserved: bigint;
  chainPaid: bigint;
  dbPaid: bigint;
  dbPending: bigint;
  difference: bigint;
  status: "matched" | "difference";
}

export type ReconcileErrorCode = "CHAIN_READ_FAILED" | "BATCH_CAP_EXCEEDED";

export class ReconcileError extends Error {
  readonly code: ReconcileErrorCode;

  constructor(code: ReconcileErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ReconcileError";
    this.code = code;
  }
}

const DEFAULT_MAX_BATCHES = 5_000;

/**
 * Snapshot one daily reconciliation row.
 * Chain balance and reserved liability are recorded as context;
 * the check itself is dbPaid minus the on-chain paid totals, so a
 * non-zero difference means the database mirror drifted from chain.
 */
export async function runReconcile(deps: ReconcileDeps): Promise<ReconcileResult> {
  const maxBatches = deps.maxBatches ?? DEFAULT_MAX_BATCHES;
  if (!Number.isInteger(maxBatches) || maxBatches < 1) {
    throw new RangeError("maxBatches must be at least 1.");
  }
  const now = deps.now ?? (() => new Date());

  const pool = await readPool(deps);
  if (pool.nextBatchId - 1n > BigInt(maxBatches)) {
    throw new ReconcileError(
      "BATCH_CAP_EXCEEDED",
      `batch scan capped at ${maxBatches}; the pool holds more batches.`,
    );
  }
  let chainPaid = 0n;
  for (let id = 1n; id < pool.nextBatchId; id += 1n) {
    const batch = await readBatch(deps, id);
    if (batch) {
      chainPaid += batch.paidAmount;
    }
  }

  const totals = await deps.store.loadClaimTotals();
  const difference = totals.paid - chainPaid;
  const status = difference === 0n ? "matched" : "difference";
  const date = now().toISOString().slice(0, 10);
  await deps.store.saveSnapshot({
    date,
    chainBalance: pool.poolBalance,
    chainReserved: pool.reservedLiability,
    dbPaid: totals.paid,
    dbPending: totals.pending,
    difference,
    status,
  });
  return {
    action: "reconciled",
    date,
    chainBalance: pool.poolBalance,
    chainReserved: pool.reservedLiability,
    chainPaid,
    dbPaid: totals.paid,
    dbPending: totals.pending,
    difference,
    status,
  };
}

async function readPool(deps: ReconcileDeps) {
  try {
    return await deps.client.getPoolState();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ReconcileError("CHAIN_READ_FAILED", `failed to read pool state: ${detail}`, {
      cause: error,
    });
  }
}

async function readBatch(deps: ReconcileDeps, batchId: bigint) {
  try {
    return await deps.client.getBatch(batchId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ReconcileError(
      "CHAIN_READ_FAILED",
      `failed to read batch ${batchId}: ${detail}`,
      { cause: error },
    );
  }
}
