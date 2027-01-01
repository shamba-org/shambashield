import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Accepted webhook signatures, kept so retries cannot replay after a restart. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").primaryKey(),
    provider: text("provider").notNull(),
    signatureHash: text("signature_hash").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    uniqueIndex("webhook_events_signature_uq").on(table.provider, table.signatureHash),
    index("webhook_events_expires_idx").on(table.expiresAt),
  ],
);
