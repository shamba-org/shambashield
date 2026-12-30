import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const chainTransactionStatus = pgEnum("chain_transaction_status", [
  "pending",
  "submitted",
  "confirmed",
  "failed",
]);

/**
 * Outbound chain transaction record.
 * Never store signed XDR or private keys in this table.
 */
export const chainTransactions = pgTable(
  "chain_transactions",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind").notNull(),
    entityId: uuid("entity_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    txHash: text("tx_hash"),
    status: chainTransactionStatus("status").notNull().default("pending"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("chain_transactions_idempotency_key_uq").on(
      table.idempotencyKey,
    ),
    index("chain_transactions_entity_idx").on(table.entityId),
    index("chain_transactions_status_idx").on(table.status),
  ],
);

/** Resumable event sync cursor per network and contract. */
export const chainCursor = pgTable(
  "chain_cursor",
  {
    network: text("network").notNull(),
    contractId: text("contract_id").notNull(),
    lastLedger: bigint("last_ledger", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    lastEventCursor: text("last_event_cursor"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      columns: [table.network, table.contractId],
      name: "chain_cursor_pk",
    }),
  ],
);
