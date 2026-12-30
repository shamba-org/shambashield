import {
  bigint,
  date,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const reconciliationStatus = pgEnum("reconciliation_status", [
  "matched",
  "difference",
]);

/** One reconciliation snapshot. A non-zero difference needs an explanation. */
export const dailyReconciliations = pgTable(
  "daily_reconciliations",
  {
    id: uuid("id").primaryKey(),
    date: date("date", { mode: "string" }).notNull(),
    chainBalance: bigint("chain_balance", { mode: "bigint" }).notNull(),
    chainReserved: bigint("chain_reserved", { mode: "bigint" }).notNull(),
    dbPaid: bigint("db_paid", { mode: "bigint" }).notNull(),
    dbPending: bigint("db_pending", { mode: "bigint" }).notNull(),
    difference: bigint("difference", { mode: "bigint" }).notNull(),
    status: reconciliationStatus("status").notNull().default("matched"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("daily_reconciliations_date_uq").on(table.date),
  ],
);
