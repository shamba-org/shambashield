import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { coverBatches } from "./batches.ts";
import { enrollments } from "./enrollments.ts";

export const claimStatus = pgEnum("claim_status", [
  "pending",
  "submitted",
  "confirmed",
  "failed",
]);

/** One claim attempt record per enrollment. Chain events are the source of truth. */
export const claims = pgTable(
  "claims",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => coverBatches.id),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    wallet: text("wallet").notNull(),
    amountStroops: bigint("amount_stroops", { mode: "bigint" }).notNull(),
    status: claimStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    txHash: text("tx_hash"),
    paidAt: timestamp("paid_at", { withTimezone: true, mode: "date" }),
    failureCode: text("failure_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("claims_enrollment_uq").on(table.enrollmentId),
    index("claims_batch_status_idx").on(table.batchId, table.status),
    check("claims_amount_positive_ck", sql`${table.amountStroops} > 0`),
    check("claims_attempts_non_negative_ck", sql`${table.attempts} >= 0`),
  ],
);
