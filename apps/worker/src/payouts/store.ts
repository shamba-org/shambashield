import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  claims,
  coverBatches,
  enrollments,
  type Database,
} from "@shambashield/db";

/** Claim attempts stop here; the enrollment moves to exception for review. */
export const MAX_CLAIM_ATTEMPTS = 5;

export interface ClaimKeeperBatch {
  id: string;
  onchainBatchId: bigint;
  payoutAmountStroops: bigint;
  status: string;
}

export interface PendingClaimant {
  enrollmentId: string;
  wallet: string;
  leafHash: string;
  proof: string[];
  attempts: number;
}

export interface ClaimSubmission {
  batchId: string;
  enrollmentId: string;
  wallet: string;
  amountStroops: bigint;
  txHash: string;
}

export interface ClaimKeeperStore {
  loadBatch(batchId: string): Promise<ClaimKeeperBatch | null>;
  loadPendingClaimants(batchId: string, limit: number): Promise<PendingClaimant[]>;
  saveClaimSubmitted(row: ClaimSubmission): Promise<void>;
  recordClaimFailure(row: {
    batchId: string;
    enrollmentId: string;
    wallet: string;
    amountStroops: bigint;
    failureCode: string;
  }): Promise<number>;
  markEnrollmentException(enrollmentId: string): Promise<void>;
  healClaimPaid(row: {
    batchId: string;
    enrollmentId: string;
    wallet: string;
    amountStroops: bigint;
    paidAt: Date;
  }): Promise<void>;
}

export function drizzleClaimKeeperStore(db: Database): ClaimKeeperStore {
  return {
    async loadBatch(batchId: string): Promise<ClaimKeeperBatch | null> {
      const rows = await db
        .select({
          id: coverBatches.id,
          onchainBatchId: coverBatches.onchainBatchId,
          payoutAmountStroops: coverBatches.payoutAmountStroops,
          status: coverBatches.status,
        })
        .from(coverBatches)
        .where(eq(coverBatches.id, batchId))
        .limit(1);
      const row = rows[0];
      if (!row || row.onchainBatchId === null) {
        return null;
      }
      return { ...row, onchainBatchId: row.onchainBatchId };
    },

    async loadPendingClaimants(batchId: string, limit: number): Promise<PendingClaimant[]> {
      const rows = await db
        .select({
          enrollmentId: enrollments.id,
          wallet: enrollments.payoutAddress,
          leafHash: enrollments.leafHash,
          proof: enrollments.merkleProof,
          attempts: sql<number>`coalesce(${claims.attempts}, 0)`.as("attempts"),
        })
        .from(enrollments)
        .leftJoin(claims, eq(claims.enrollmentId, enrollments.id))
        .where(
          and(
            eq(enrollments.batchId, batchId),
            eq(enrollments.status, "enrolled"),
            or(
              isNull(claims.id),
              inArray(claims.status, ["pending", "failed"]),
            ),
          ),
        )
        .limit(limit);
      return rows.filter((row) => row.attempts < MAX_CLAIM_ATTEMPTS);
    },

    async saveClaimSubmitted(row: ClaimSubmission): Promise<void> {
      await db
        .insert(claims)
        .values({
          id: randomUUID(),
          batchId: row.batchId,
          enrollmentId: row.enrollmentId,
          wallet: row.wallet,
          amountStroops: row.amountStroops,
          status: "submitted",
          attempts: 1,
          txHash: row.txHash,
        })
        .onConflictDoUpdate({
          target: claims.enrollmentId,
          set: {
            status: "submitted",
            amountStroops: row.amountStroops,
            txHash: row.txHash,
            failureCode: null,
            attempts: sql`${claims.attempts} + 1`,
            updatedAt: new Date(),
          },
          // A late keeper result must not overwrite a claim already confirmed on chain.
          setWhere: ne(claims.status, "confirmed"),
        });
    },

    async recordClaimFailure(row: {
      batchId: string;
      enrollmentId: string;
      wallet: string;
      amountStroops: bigint;
      failureCode: string;
    }): Promise<number> {
      const rows = await db
        .insert(claims)
        .values({
          id: randomUUID(),
          batchId: row.batchId,
          enrollmentId: row.enrollmentId,
          wallet: row.wallet,
          amountStroops: row.amountStroops,
          status: "failed",
          attempts: 1,
          failureCode: row.failureCode,
        })
        .onConflictDoUpdate({
          target: claims.enrollmentId,
          set: {
            status: "failed",
            failureCode: row.failureCode,
            attempts: sql`${claims.attempts} + 1`,
            updatedAt: new Date(),
          },
          // A late failure from an overlapping keeper must not overwrite a confirmed claim.
          setWhere: ne(claims.status, "confirmed"),
        })
        .returning({ attempts: claims.attempts });
      return rows[0]?.attempts ?? 0;
    },

    async markEnrollmentException(enrollmentId: string): Promise<void> {
      await db
        .update(enrollments)
        .set({ status: "exception" })
        .where(
          and(eq(enrollments.id, enrollmentId), eq(enrollments.status, "enrolled")),
        );
    },

    async healClaimPaid(row: {
      batchId: string;
      enrollmentId: string;
      wallet: string;
      amountStroops: bigint;
      paidAt: Date;
    }): Promise<void> {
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
            paidAt: row.paidAt,
          })
          .onConflictDoUpdate({
            target: claims.enrollmentId,
            set: {
              status: "confirmed",
              amountStroops: row.amountStroops,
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
