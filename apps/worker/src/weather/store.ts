import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  coverBatches,
  weatherObservations,
  type Database,
} from "@shambashield/db";

export interface BatchWeatherInput {
  id: string;
  gridCellId: string;
  timezone: string;
  seasonStart: Date;
  seasonEnd: Date;
  evaluationTs: Date;
  thresholdMmX100: number;
  status: string;
}

export type ObservationRole = "primary" | "check";

export interface ObservationRow {
  batchId: string;
  role: ObservationRole;
  source: string;
  gridCellId: string;
  seasonStart: Date;
  seasonEnd: Date;
  rainfallMmX100: number;
  expectedDays: number;
  observedDays: number;
  rawUri: string;
  rawSha256: string;
  datasetVersion: string;
  computedAt: Date;
}

export interface WeatherStore {
  loadBatchForWeather(batchId: string): Promise<BatchWeatherInput | null>;
  loadObservations(batchId: string): Promise<ObservationRow[]>;
  /**
   * Insert new observation rows. The job skips rows whose raw hash
   * already exists and escalates on hash changes, so a conflicting
   * insert means a concurrent run and must fail loudly.
   */
  saveObservations(rows: readonly ObservationRow[]): Promise<void>;
}

export function drizzleWeatherStore(db: Database): WeatherStore {
  return {
    async loadBatchForWeather(batchId: string): Promise<BatchWeatherInput | null> {
      const rows = await db
        .select({
          id: coverBatches.id,
          gridCellId: coverBatches.gridCellId,
          timezone: coverBatches.timezone,
          seasonStart: coverBatches.seasonStartTs,
          seasonEnd: coverBatches.seasonEndTs,
          evaluationTs: coverBatches.evaluationTs,
          thresholdMmX100: coverBatches.thresholdMmX100,
          status: coverBatches.status,
        })
        .from(coverBatches)
        .where(eq(coverBatches.id, batchId))
        .limit(1);
      return rows[0] ?? null;
    },

    async loadObservations(batchId: string): Promise<ObservationRow[]> {
      return db
        .select({
          batchId: weatherObservations.batchId,
          role: weatherObservations.role,
          source: weatherObservations.source,
          gridCellId: weatherObservations.gridCellId,
          seasonStart: weatherObservations.seasonStart,
          seasonEnd: weatherObservations.seasonEnd,
          rainfallMmX100: weatherObservations.rainfallMmX100,
          expectedDays: weatherObservations.expectedDays,
          observedDays: weatherObservations.observedDays,
          rawUri: weatherObservations.rawUri,
          rawSha256: weatherObservations.rawSha256,
          datasetVersion: weatherObservations.datasetVersion,
          computedAt: weatherObservations.computedAt,
        })
        .from(weatherObservations)
        .where(eq(weatherObservations.batchId, batchId));
    },

    async saveObservations(rows: readonly ObservationRow[]): Promise<void> {
      if (rows.length === 0) {
        return;
      }
      await db.insert(weatherObservations).values(
        rows.map((row) => ({
          id: randomUUID(),
          ...row,
        })),
      );
    },
  };
}
