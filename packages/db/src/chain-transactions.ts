import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import type { Database } from "./client.ts";
import { chainTransactions } from "./schema/chain.ts";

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
