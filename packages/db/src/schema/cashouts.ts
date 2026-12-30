import { sql } from "drizzle-orm";
import {
  bigint,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { claims } from "./claims.ts";

export const cashoutStatus = pgEnum("cashout_status", [
  "pending",
  "paid",
  "failed",
  "reversed",
]);

/** Mobile-money cash-out request for a confirmed on-chain payout. */
export const cashoutRequests = pgTable(
  "cashout_requests",
  {
    id: uuid("id").primaryKey(),
    claimId: uuid("claim_id")
      .notNull()
      .references(() => claims.id),
    provider: text("provider").notNull(),
    externalId: text("external_id"),
    status: cashoutStatus("status").notNull().default("pending"),
    amountLocal: bigint("amount_local", { mode: "bigint" }),
    currency: text("currency"),
    failureCode: text("failure_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cashout_requests_claim_uq").on(table.claimId),
    uniqueIndex("cashout_requests_provider_external_uq")
      .on(table.provider, table.externalId)
      .where(sql`${table.externalId} IS NOT NULL`),
    index("cashout_requests_status_idx").on(table.status),
  ],
);
