import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import {
  cashoutRequests,
  claims,
  coverBatches,
  oracleProposals,
  weatherObservations,
  type Database,
} from "@shambashield/db";

/** Queries that find work for periodic worker sweeps. */
export interface JobCandidates {
  /** Active batches past evaluation with fewer than two stored observation roles. */
  dueWeatherBatches(now: Date, limit: number): Promise<string[]>;
  /** Active on-chain batches with both observations and no submitted proposal. */
  proposalBatches(now: Date, limit: number): Promise<string[]>;
  /** Batches waiting on the challenge window or a resolution mirror. */
  finalizeBatches(limit: number): Promise<string[]>;
  /** Triggered on-chain batches that may have pending claims. */
  triggeredBatches(limit: number): Promise<string[]>;
  /** Confirmed claims with no cash-out row, or a cash-out that can be retried. */
  cashoutClaimIds(limit: number): Promise<string[]>;
  /** Batches with at least one pending cash-out row. */
  pendingCashoutBatchIds(limit: number): Promise<string[]>;
}

export function drizzleJobCandidates(db: Database): JobCandidates {
  return {
    async dueWeatherBatches(now: Date, limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: coverBatches.id })
        .from(coverBatches)
        .where(
          and(
            eq(coverBatches.status, "active"),
            lte(coverBatches.evaluationTs, now),
            sql`(
              select count(distinct ${weatherObservations.role})
              from ${weatherObservations}
              where ${weatherObservations.batchId} = ${coverBatches.id}
            ) < 2`,
          ),
        )
        .orderBy(asc(coverBatches.evaluationTs))
        .limit(limit);
      return rows.map((row) => row.id);
    },

    async proposalBatches(now: Date, limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: coverBatches.id })
        .from(coverBatches)
        .where(
          and(
            eq(coverBatches.status, "active"),
            isNotNull(coverBatches.onchainBatchId),
            lte(coverBatches.evaluationTs, now),
            sql`exists (
              select 1 from ${weatherObservations}
              where ${weatherObservations.batchId} = ${coverBatches.id}
                and ${weatherObservations.role} = 'primary'
            )`,
            sql`exists (
              select 1 from ${weatherObservations}
              where ${weatherObservations.batchId} = ${coverBatches.id}
                and ${weatherObservations.role} = 'check'
            )`,
            sql`not exists (
              select 1 from ${oracleProposals}
              where ${oracleProposals.batchId} = ${coverBatches.id}
                and ${oracleProposals.txHash} is not null
            )`,
          ),
        )
        .orderBy(asc(coverBatches.evaluationTs))
        .limit(limit);
      return rows.map((row) => row.id);
    },

    async finalizeBatches(limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: coverBatches.id })
        .from(coverBatches)
        .where(
          and(
            inArray(coverBatches.status, ["trigger_proposed", "disputed"]),
            isNotNull(coverBatches.onchainBatchId),
          ),
        )
        .orderBy(asc(coverBatches.evaluationTs))
        .limit(limit);
      return rows.map((row) => row.id);
    },

    async triggeredBatches(limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: coverBatches.id })
        .from(coverBatches)
        .where(
          and(eq(coverBatches.status, "triggered"), isNotNull(coverBatches.onchainBatchId)),
        )
        .orderBy(asc(coverBatches.evaluationTs))
        .limit(limit);
      return rows.map((row) => row.id);
    },

    async cashoutClaimIds(limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: claims.id })
        .from(claims)
        .leftJoin(cashoutRequests, eq(cashoutRequests.claimId, claims.id))
        .where(
          and(
            eq(claims.status, "confirmed"),
            or(
              isNull(cashoutRequests.id),
              eq(cashoutRequests.status, "failed"),
              and(
                eq(cashoutRequests.status, "pending"),
                isNull(cashoutRequests.externalId),
              ),
            ),
          ),
        )
        .orderBy(asc(claims.updatedAt))
        .limit(limit);
      return rows.map((row) => row.id);
    },

    async pendingCashoutBatchIds(limit: number): Promise<string[]> {
      const rows = await db
        .selectDistinct({ batchId: claims.batchId })
        .from(cashoutRequests)
        .innerJoin(claims, eq(claims.id, cashoutRequests.claimId))
        .where(eq(cashoutRequests.status, "pending"))
        .limit(limit);
      return rows.map((row) => row.batchId);
    },
  };
}
