import {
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
import { users } from "./users.ts";

export const observationStatus = pgEnum("observation_status", [
  "proposed",
  "challenged",
  "finalized",
  "failed",
]);

export const resolutionOutcome = pgEnum("resolution_outcome", [
  "triggered",
  "expired",
]);
export const resolutionMethod = pgEnum("resolution_method", [
  "oracle_finalized",
  "admin_dispute",
  "admin_fallback",
]);

/** Off-chain mirror of one oracle proposal. The contract accepts one per batch. */
export const oracleProposals = pgTable(
  "oracle_proposals",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => coverBatches.id),
    rainfallMmX100: integer("rainfall_mm_x100").notNull(),
    dataHash: text("data_hash").notNull(),
    observedAt: timestamp("observed_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    signatures: jsonb("signatures").$type<string[]>().notNull(),
    txHash: text("tx_hash"),
    proposedAt: timestamp("proposed_at", {
      withTimezone: true,
      mode: "date",
    }),
    challengeDeadline: timestamp("challenge_deadline", {
      withTimezone: true,
      mode: "date",
    }),
    status: observationStatus("status").notNull().default("proposed"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("oracle_proposals_batch_uq").on(table.batchId),
    index("oracle_proposals_status_idx").on(table.status),
  ],
);

/** Final outcome record for one batch. */
export const batchResolutions = pgTable(
  "batch_resolutions",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => coverBatches.id),
    outcome: resolutionOutcome("outcome").notNull(),
    method: resolutionMethod("method").notNull(),
    evidenceHash: text("evidence_hash").notNull(),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    txHash: text("tx_hash"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("batch_resolutions_batch_uq").on(table.batchId),
    index("batch_resolutions_outcome_idx").on(table.outcome),
  ],
);
