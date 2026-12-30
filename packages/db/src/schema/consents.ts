import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { farmers } from "./farmers.ts";
import { users } from "./users.ts";

export const consentMethod = pgEnum("consent_method", [
  "oral",
  "written",
  "agent_assisted",
]);

/** One current consent row per farmer and consent version. */
export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey(),
    farmerId: uuid("farmer_id")
      .notNull()
      .references(() => farmers.id),
    version: text("version").notNull(),
    language: text("language").notNull(),
    capturedBy: uuid("captured_by")
      .notNull()
      .references(() => users.id),
    capturedAt: timestamp("captured_at", { withTimezone: true, mode: "date" })
      .notNull(),
    method: consentMethod("method").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("consents_farmer_version_uq").on(
      table.farmerId,
      table.version,
    ),
  ],
);
