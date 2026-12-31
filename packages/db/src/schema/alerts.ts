import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const opsAlertSeverity = pgEnum("ops_alert_severity", [
  "info",
  "warning",
  "critical",
]);

/**
 * Sent operations alerts, keyed for dedupe. One row per dedupe key;
 * a resend updates sent_at after the cooldown instead of spamming.
 * Alert text must never hold PII or secrets, only IDs and codes.
 */
export const opsAlerts = pgTable(
  "ops_alerts",
  {
    id: uuid("id").primaryKey(),
    dedupeKey: text("dedupe_key").notNull(),
    code: text("code").notNull(),
    severity: opsAlertSeverity("severity").notNull(),
    entityId: text("entity_id"),
    message: text("message").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ops_alerts_dedupe_key_uq").on(table.dedupeKey),
    index("ops_alerts_code_idx").on(table.code),
  ],
);
