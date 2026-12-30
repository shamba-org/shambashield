import { sql } from "drizzle-orm";
import {
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations.ts";

export const farmerStatus = pgEnum("farmer_status", ["active", "inactive"]);
export const payoutAccountStatus = pgEnum("payout_account_status", [
  "active",
  "replaced",
]);

/**
 * Farmer record for one cooperative.
 * Names and phone numbers are encrypted by the API before storage.
 * Plain SHA-256 is not used for phone lookup.
 */
export const farmers = pgTable(
  "farmers",
  {
    id: uuid("id").primaryKey(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    externalRef: text("external_ref").notNull(),
    fullNameEnc: text("full_name_enc").notNull(),
    phoneEnc: text("phone_enc").notNull(),
    phoneHash: text("phone_hash").notNull(),
    lat: numeric("lat", { precision: 8, scale: 6 }).notNull(),
    lon: numeric("lon", { precision: 9, scale: 6 }).notNull(),
    gridCellId: text("grid_cell_id").notNull(),
    status: farmerStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("farmers_org_external_ref_uq").on(
      table.orgId,
      table.externalRef,
    ),
    index("farmers_org_idx").on(table.orgId),
    index("farmers_phone_hash_idx").on(table.phoneHash),
  ],
);

/** Payout wallet history. Only one row per farmer may be active. */
export const farmerPayoutAccounts = pgTable(
  "farmer_payout_accounts",
  {
    id: uuid("id").primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmers.id),
    stellarAddress: text("stellar_address").notNull(),
    provider: text("provider").notNull(),
    status: payoutAccountStatus("status").notNull().default("active"),
    verifiedAt: timestamp("verified_at", { withTimezone: true, mode: "date" }),
    replacedAt: timestamp("replaced_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("farmer_payout_accounts_farmer_idx").on(table.farmerId),
    uniqueIndex("farmer_payout_accounts_active_uq")
      .on(table.farmerId)
      .where(sql`${table.status} = 'active'`),
  ],
);
