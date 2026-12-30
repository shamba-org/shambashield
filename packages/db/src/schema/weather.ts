import { sql } from "drizzle-orm";
import {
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

export const weatherRole = pgEnum("weather_role", ["primary", "check"]);

/**
 * Stored rainfall snapshot for one batch.
 * Raw files stay in object storage and are referenced by URI and SHA-256.
 */
export const weatherObservations = pgTable(
  "weather_observations",
  {
    id: uuid("id").primaryKey(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => coverBatches.id),
    role: weatherRole("role").notNull(),
    source: text("source").notNull(),
    gridCellId: text("grid_cell_id").notNull(),
    seasonStart: timestamp("season_start", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    seasonEnd: timestamp("season_end", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    rainfallMmX100: integer("rainfall_mm_x100").notNull(),
    expectedDays: integer("expected_days").notNull(),
    observedDays: integer("observed_days").notNull(),
    rawUri: text("raw_uri").notNull(),
    rawSha256: text("raw_sha256").notNull(),
    datasetVersion: text("dataset_version").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true, mode: "date" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("weather_observations_batch_role_source_uq").on(
      table.batchId,
      table.role,
      table.source,
    ),
    index("weather_observations_batch_idx").on(table.batchId),
    check(
      "weather_observations_rainfall_non_negative_ck",
      sql`${table.rainfallMmX100} >= 0`,
    ),
    check(
      "weather_observations_expected_days_positive_ck",
      sql`${table.expectedDays} > 0`,
    ),
    check(
      "weather_observations_coverage_ck",
      sql`${table.observedDays} >= 0 AND ${table.observedDays} <= ${table.expectedDays}`,
    ),
  ],
);
