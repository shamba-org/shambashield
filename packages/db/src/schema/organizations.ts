import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const organizationStatus = pgEnum("organization_status", [
  "invited",
  "active",
  "suspended",
]);

/** Cooperative or aggregator that buys cover for its members. */
export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    country: text("country").notNull(),
    region: text("region").notNull(),
    settlementAddress: text("settlement_address").notNull(),
    status: organizationStatus("status").notNull().default("invited"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("organizations_settlement_address_uq").on(
      table.settlementAddress,
    ),
  ],
);
