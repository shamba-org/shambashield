import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import {
  batchResolutions,
  claims,
  coverBatches,
  enrollments,
  oracleProposals,
  type Database,
} from "@shambashield/db";
import { drizzleProposalStore, type ProposalStore } from "../weather/store.ts";
import { loadCursor, saveCursor, type ChainCursorState } from "./cursor.ts";

export interface UnlinkedBatch {
  id: string;
  orgId: string;
  gridCellId: string;
  evaluationTs: Date;
  thresholdMmX100: number;
  merkleRoot: string | null;
  totalLiabilityStroops: bigint;
}

export type ResolutionOutcome = typeof batchResolutions.$inferSelect["outcome"];
export type ResolutionMethod = typeof batchResolutions.$inferSelect["method"];

export interface NewResolution {
  batchId: string;
  outcome: ResolutionOutcome;
  method: ResolutionMethod;
  evidenceHash: string;
  txHash: string;
}

export interface ClaimConfirmation {
  enrollmentId: string;
  batchId: string;
  wallet: string;
  amountStroops: bigint;
  txHash: string;
  paidAt: Date;
}

export interface ChainSyncStore extends ProposalStore {
  loadSyncCursor(network: string, contractId: string): Promise<ChainCursorState>;
  saveSyncCursor(cursor: ChainCursorState): Promise<void>;
  loadBatchByOnchainId(onchainBatchId: bigint): Promise<{ id: string } | null>;
  loadUnlinkedBatches(): Promise<UnlinkedBatch[]>;
  linkBatchOnchainId(id: string, onchainBatchId: bigint): Promise<void>;
  setProposalChallenge(batchId: string, challengeDeadline: Date): Promise<void>;
  recordResolution(row: NewResolution): Promise<void>;
  findEnrollment(batchId: string, wallet: string): Promise<{ id: string } | null>;
  confirmClaim(row: ClaimConfirmation): Promise<void>;
}

export function drizzleChainSyncStore(db: Database): ChainSyncStore {
  const proposals = drizzleProposalStore(db);
  return {
    ...proposals,

    async loadSyncCursor(network: string, contractId: string): Promise<ChainCursorState> {
      return loadCursor(db, network, contractId);
    },

    async saveSyncCursor(cursor: ChainCursorState): Promise<void> {
      await saveCursor(db, cursor);
    },

    async loadBatchByOnchainId(onchainBatchId: bigint): Promise<{ id: string } | null> {
      const rows = await db
        .select({ id: coverBatches.id })
        .from(coverBatches)
        .where(eq(coverBatches.onchainBatchId, onchainBatchId))
        .limit(1);
      return rows[0] ?? null;
    },

    async loadUnlinkedBatches(): Promise<UnlinkedBatch[]> {
      return db
        .select({
          id: coverBatches.id,
          orgId: coverBatches.orgId,
          gridCellId: coverBatches.gridCellId,
          evaluationTs: coverBatches.evaluationTs,
          thresholdMmX100: coverBatches.thresholdMmX100,
          merkleRoot: coverBatches.merkleRoot,
          totalLiabilityStroops: coverBatches.totalLiabilityStroops,
        })
        .from(coverBatches)
        .where(isNull(coverBatches.onchainBatchId));
    },

    async linkBatchOnchainId(id: string, onchainBatchId: bigint): Promise<void> {
      await db
        .update(coverBatches)
        .set({ onchainBatchId, status: "active", updatedAt: new Date() })
        .where(eq(coverBatches.id, id));
    },

    async setProposalChallenge(batchId: string, challengeDeadline: Date): Promise<void> {
      await db
        .update(oracleProposals)
        .set({ challengeDeadline })
        .where(eq(oracleProposals.batchId, batchId));
    },

    async recordResolution(row: NewResolution): Promise<void> {
      await db
        .insert(batchResolutions)
        .values({ id: randomUUID(), ...row })
        .onConflictDoNothing({ target: batchResolutions.batchId });
    },

    async findEnrollment(batchId: string, wallet: string): Promise<{ id: string } | null> {
      const rows = await db
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.batchId, batchId), eq(enrollments.payoutAddress, wallet)))
        .limit(1);
      return rows[0] ?? null;
    },

    async confirmClaim(row: ClaimConfirmation): Promise<void> {
      await db.transaction(async (tx) => {
        await tx
          .insert(claims)
          .values({
            id: randomUUID(),
            batchId: row.batchId,
            enrollmentId: row.enrollmentId,
            wallet: row.wallet,
            amountStroops: row.amountStroops,
            status: "confirmed",
            txHash: row.txHash,
            paidAt: row.paidAt,
          })
          .onConflictDoUpdate({
            target: claims.enrollmentId,
            set: {
              status: "confirmed",
              amountStroops: row.amountStroops,
              txHash: row.txHash,
              paidAt: row.paidAt,
              failureCode: null,
              updatedAt: new Date(),
            },
          });
        await tx
          .update(enrollments)
          .set({ status: "paid" })
          .where(eq(enrollments.id, row.enrollmentId));
      });
    },
  };
}
