import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  coverBatches,
  oracleProposals,
  weatherObservations,
  type Database,
} from "@shambashield/db";

export interface BatchWeatherInput {
  id: string;
  onchainBatchId: bigint | null;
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
          onchainBatchId: coverBatches.onchainBatchId,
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

export interface ProposalRecord {
  id: string;
  batchId: string;
  rainfallMmX100: number;
  dataHash: string;
  observedAt: Date;
  /** Encoded as `signer:signature` hex pairs. */
  signatures: string[];
  txHash: string | null;
  status: string;
}

export interface NewProposal {
  batchId: string;
  rainfallMmX100: number;
  dataHash: string;
  observedAt: Date;
  signatures: string[];
}

export type CoverBatchStatus = typeof coverBatches.$inferSelect["status"];
export type ProposalStatus = typeof oracleProposals.$inferSelect["status"];

export interface ProposalStore extends WeatherStore {
  loadProposal(batchId: string): Promise<ProposalRecord | null>;
  saveProposal(row: NewProposal): Promise<string>;
  setProposalSubmitted(id: string, txHash: string, proposedAt: Date): Promise<void>;
  setProposalStatus(batchId: string, status: ProposalStatus): Promise<void>;
  setBatchStatus(batchId: string, status: CoverBatchStatus): Promise<void>;
}

export function drizzleProposalStore(db: Database): ProposalStore {
  const weather = drizzleWeatherStore(db);
  return {
    ...weather,

    async loadProposal(batchId: string): Promise<ProposalRecord | null> {
      const rows = await db
        .select({
          id: oracleProposals.id,
          batchId: oracleProposals.batchId,
          rainfallMmX100: oracleProposals.rainfallMmX100,
          dataHash: oracleProposals.dataHash,
          observedAt: oracleProposals.observedAt,
          signatures: oracleProposals.signatures,
          txHash: oracleProposals.txHash,
          status: oracleProposals.status,
        })
        .from(oracleProposals)
        .where(eq(oracleProposals.batchId, batchId))
        .limit(1);
      return rows[0] ?? null;
    },

    async saveProposal(row: NewProposal): Promise<string> {
      const id = randomUUID();
      await db.insert(oracleProposals).values({ id, ...row });
      return id;
    },

    async setProposalSubmitted(id: string, txHash: string, proposedAt: Date): Promise<void> {
      await db
        .update(oracleProposals)
        .set({ txHash, proposedAt })
        .where(eq(oracleProposals.id, id));
    },

    async setProposalStatus(batchId: string, status: ProposalStatus): Promise<void> {
      await db.update(oracleProposals).set({ status }).where(eq(oracleProposals.batchId, batchId));
    },

    async setBatchStatus(batchId: string, status: CoverBatchStatus): Promise<void> {
      await db
        .update(coverBatches)
        .set({ status, updatedAt: new Date() })
        .where(eq(coverBatches.id, batchId));
    },
  };
}
