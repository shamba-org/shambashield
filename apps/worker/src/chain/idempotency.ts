import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { chainTransactions, type Database } from "@shambashield/db";
import {
  SubmitError,
  submitWithRecord,
  type ChainSubmitInput,
  type SubmitDeps,
  type SubmittedTransaction,
} from "./submit.ts";

export type ChainTransactionStatus =
  | "pending"
  | "submitted"
  | "confirmed"
  | "failed";

export interface ChainTransactionRecord {
  id: string;
  kind: string;
  entityId: string | null;
  idempotencyKey: string;
  txHash: string | null;
  status: ChainTransactionStatus;
}

export interface ChainTransactionStore {
  /**
   * Claim an idempotency key. New keys and previously failed keys are
   * acquired; pending, submitted, and confirmed keys are not.
   */
  reserve(input: {
    kind: string;
    idempotencyKey: string;
    entityId?: string | null;
  }): Promise<{ acquired: boolean; row: ChainTransactionRecord }>;
  markSubmitted(id: string, txHash: string): Promise<void>;
  markConfirmed(id: string, txHash: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
}

const MAX_ERROR_LENGTH = 1_000;

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, MAX_ERROR_LENGTH);
}

/** PostgreSQL-backed outbound transaction idempotency. */
export function drizzleChainTxStore(db: Database): ChainTransactionStore {
  const columns = {
    id: chainTransactions.id,
    kind: chainTransactions.kind,
    entityId: chainTransactions.entityId,
    idempotencyKey: chainTransactions.idempotencyKey,
    txHash: chainTransactions.txHash,
    status: chainTransactions.status,
  };

  async function loadByKey(idempotencyKey: string): Promise<ChainTransactionRecord> {
    const rows = await db
      .select(columns)
      .from(chainTransactions)
      .where(eq(chainTransactions.idempotencyKey, idempotencyKey))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new Error(`chain transaction ${idempotencyKey} disappeared.`);
    }
    return row;
  }

  return {
    async reserve(input) {
      const inserted = await db
        .insert(chainTransactions)
        .values({
          id: randomUUID(),
          kind: input.kind,
          entityId: input.entityId ?? null,
          idempotencyKey: input.idempotencyKey,
          status: "pending",
        })
        .onConflictDoNothing({ target: chainTransactions.idempotencyKey })
        .returning(columns);
      if (inserted[0]) {
        return { acquired: true, row: inserted[0] };
      }

      const existing = await loadByKey(input.idempotencyKey);
      if (existing.status !== "failed") {
        return { acquired: false, row: existing };
      }

      const retried = await db
        .update(chainTransactions)
        .set({ status: "pending", txHash: null, error: null })
        .where(
          and(
            eq(chainTransactions.id, existing.id),
            eq(chainTransactions.status, "failed"),
          ),
        )
        .returning(columns);
      if (retried[0]) {
        return { acquired: true, row: retried[0] };
      }
      return { acquired: false, row: await loadByKey(input.idempotencyKey) };
    },

    async markSubmitted(id, txHash) {
      await db
        .update(chainTransactions)
        .set({ status: "submitted", txHash, error: null })
        .where(eq(chainTransactions.id, id));
    },

    async markConfirmed(id, txHash) {
      await db
        .update(chainTransactions)
        .set({ status: "confirmed", txHash, error: null })
        .where(eq(chainTransactions.id, id));
    },

    async markFailed(id, error) {
      await db
        .update(chainTransactions)
        .set({ status: "failed", error: error.slice(0, MAX_ERROR_LENGTH) })
        .where(
          and(
            eq(chainTransactions.id, id),
            ne(chainTransactions.status, "confirmed"),
          ),
        );
    },
  };
}

export type IdempotentSubmitResult =
  | {
      skipped: true;
      txHash: string | null;
      status: ChainTransactionStatus;
    }
  | {
      skipped: false;
      txHash: string;
      ledger: number;
    };

/**
 * Submit at most once per idempotency key. Without a store this is the
 * old behavior; with a store, a prior pending/submitted/confirmed key
 * returns skipped instead of sending a second transaction.
 */
export async function submitWithChainIdempotency(
  input: ChainSubmitInput,
  deps: SubmitDeps,
  store: ChainTransactionStore | undefined,
  options: {
    entityId?: string | null;
    submitTx?: (
      input: ChainSubmitInput,
      deps: SubmitDeps,
    ) => Promise<SubmittedTransaction>;
  } = {},
): Promise<IdempotentSubmitResult> {
  const submitTx = options.submitTx ?? submitWithRecord;
  if (!store) {
    const submitted = await submitTx(input, deps);
    return { skipped: false, txHash: submitted.hash, ledger: submitted.ledger };
  }

  const reservation = await store.reserve({
    kind: input.kind,
    idempotencyKey: input.idempotencyKey,
    entityId: options.entityId ?? null,
  });
  if (!reservation.acquired) {
    return {
      skipped: true,
      txHash: reservation.row.txHash,
      status: reservation.row.status,
    };
  }

  let recordedHash: string | null = null;
  try {
    const submitted = await submitTx(input, {
      ...deps,
      recordHash: async (hash: string) => {
        await store.markSubmitted(reservation.row.id, hash);
        recordedHash = hash;
        await deps.recordHash(hash);
      },
    });
    await store.markConfirmed(reservation.row.id, submitted.hash);
    return { skipped: false, txHash: submitted.hash, ledger: submitted.ledger };
  } catch (error) {
    // Before a hash is recorded, the send either never happened or was
    // rejected, so the key can be retried. A FAILED confirmation is also
    // safe to retry. A timeout or local persistence error after submit
    // keeps the row submitted so the next sweep cannot double-send.
    const confirmedFailed =
      error instanceof SubmitError && error.code === "CONFIRM_FAILED";
    if (recordedHash === null || confirmedFailed) {
      await store.markFailed(reservation.row.id, errorMessage(error)).catch(() => {});
    }
    throw error;
  }
}
