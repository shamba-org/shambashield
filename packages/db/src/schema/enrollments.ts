import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { coverBatches } from "./batches.ts";
import { farmers } from "./farmers.ts";

export const enrollmentStatus = pgEnum("enrollment_status", [
  "enrolled",
  "paid",
  "exception",
]);

/**
 * Frozen enrollment snapshot for one batch.
 * Rows are immutable after the batch is submitted on chain.
 */
export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => coverBatches.id),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmers.id),
    payoutAddress: text("payout_address").notNull(),
    leafHash: text("leaf_hash").notNull(),
    leafIndex: integer("leaf_index").notNull(),
    merkleProof: jsonb("merkle_proof").$type<string[]>().notNull(),
    status: enrollmentStatus("status").notNull().default("enrolled"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("enrollments_batch_farmer_uq").on(
      table.batchId,
      table.farmerId,
    ),
    uniqueIndex("enrollments_batch_payout_address_uq").on(
      table.batchId,
      table.payoutAddress,
    ),
    uniqueIndex("enrollments_batch_leaf_index_uq").on(
      table.batchId,
      table.leafIndex,
    ),
    index("enrollments_batch_status_idx").on(table.batchId, table.status),
    check("enrollments_leaf_index_non_negative_ck", sql`${table.leafIndex} >= 0`),
  ],
);
