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
import { organizations } from "./organizations.ts";

export const batchStatus = pgEnum("batch_status", [
  "draft",
  "pending_chain",
  "active",
  "trigger_proposed",
  "disputed",
  "triggered",
  "expired",
  "chain_failed",
]);

/**
 * Off-chain mirror of one CoverPool batch.
 * On-chain state is the source of truth once the batch is submitted.
 * Money values are integer USDC stroops; rainfall is integer mm_x100.
 */
export const coverBatches = pgTable(
  "cover_batches",
  {
    id: uuid("id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    onchainBatchId: bigint("onchain_batch_id", { mode: "bigint" }),
    seasonName: text("season_name").notNull(),
    gridCellId: text("grid_cell_id").notNull(),
    timezone: text("timezone").notNull(),
    seasonStartTs: timestamp("season_start_ts", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    seasonEndTs: timestamp("season_end_ts", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    evaluationTs: timestamp("evaluation_ts", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    thresholdMmX100: integer("threshold_mm_x100").notNull(),
    payoutAmountStroops: bigint("payout_amount_stroops", {
      mode: "bigint",
    }).notNull(),
    premiumStroops: bigint("premium_stroops", { mode: "bigint" }).notNull(),
    totalLiabilityStroops: bigint("total_liability_stroops", {
      mode: "bigint",
    }).notNull(),
    merkleRoot: text("merkle_root"),
    status: batchStatus("status").notNull().default("draft"),
    txHash: text("tx_hash"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cover_batches_onchain_batch_id_uq").on(table.onchainBatchId),
    index("cover_batches_org_status_idx").on(table.orgId, table.status),
    check(
      "cover_batches_payout_positive_ck",
      sql`${table.payoutAmountStroops} > 0`,
    ),
    check(
      "cover_batches_premium_non_negative_ck",
      sql`${table.premiumStroops} >= 0`,
    ),
    check(
      "cover_batches_threshold_non_negative_ck",
      sql`${table.thresholdMmX100} >= 0`,
    ),
    check(
      "cover_batches_liability_positive_ck",
      sql`${table.totalLiabilityStroops} > 0`,
    ),
    check(
      "cover_batches_dates_ordered_ck",
      sql`${table.seasonStartTs} < ${table.seasonEndTs} AND ${table.seasonEndTs} < ${table.evaluationTs}`,
    ),
  ],
);
