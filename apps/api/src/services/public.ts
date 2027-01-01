import {
  batchResolutions,
  claims,
  coverBatches,
  enrollments,
  oracleProposals,
  type Database,
} from "@shambashield/db";
import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";

export interface PublicSummary {
  batches: { total: number; byStatus: Record<string, number> };
  farmersCovered: number;
  totalPaidStroops: string;
  totalLiabilityStroops: string;
}

export interface PublicBatch {
  id: string;
  seasonName: string;
  status: string;
  enrollmentCount: number;
  payoutAmountStroops: string;
  totalLiabilityStroops: string;
  evaluationAt: string;
  onchainBatchId: string | null;
  merkleRoot: string | null;
}

export interface PublicProposal {
  rainfallMmX100: number;
  observedAt: string;
  status: string;
  txHash: string | null;
  challengeDeadline: string | null;
}

export interface PublicResolution {
  outcome: string;
  method: string;
  evidenceHash: string | null;
  txHash: string | null;
  resolvedAt: string;
}

export interface PublicBatchDetail extends PublicBatch {
  thresholdMmX100: number;
  proposal: PublicProposal | null;
  resolution: PublicResolution | null;
}

const MAX_LIST_LIMIT = 100;

function checkedLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw new ApiProblem(400, "INVALID_LIMIT", "Limit must be between 1 and 100.");
  }
  return limit;
}

/** Aggregate transparency figures. No PII, no per-farmer data. */
export async function getPublicSummary(db: Database): Promise<PublicSummary> {
  const [statusRows, farmerRows, paidRows, liabilityRows] = await Promise.all([
    db
      .select({ status: coverBatches.status, total: count() })
      .from(coverBatches)
      .where(isNotNull(coverBatches.onchainBatchId))
      .groupBy(coverBatches.status),
    db
      .select({ total: sql<number>`count(distinct ${enrollments.farmerId})::int` })
      .from(enrollments)
      .innerJoin(coverBatches, eq(enrollments.batchId, coverBatches.id))
      .where(isNotNull(coverBatches.onchainBatchId)),
    db
      .select({ total: sql<string | null>`sum(${claims.amountStroops})` })
      .from(claims)
      .where(eq(claims.status, "confirmed")),
    db
      .select({ total: sql<string | null>`sum(${coverBatches.totalLiabilityStroops})` })
      .from(coverBatches)
      .where(isNotNull(coverBatches.onchainBatchId)),
  ]);
  const byStatus: Record<string, number> = {};
  let total = 0;
  for (const row of statusRows) {
    const countValue = Number(row.total);
    byStatus[row.status] = countValue;
    total += countValue;
  }
  return {
    batches: { total, byStatus },
    farmersCovered: Number(farmerRows[0]?.total ?? 0),
    totalPaidStroops: BigInt(paidRows[0]?.total ?? 0).toString(),
    totalLiabilityStroops: BigInt(liabilityRows[0]?.total ?? 0).toString(),
  };
}

/** Public single batch. Same safe shape as the list. */
export async function getPublicBatch(db: Database, batchId: string): Promise<PublicBatchDetail> {
  const rows = await db
    .select({
      id: coverBatches.id,
      seasonName: coverBatches.seasonName,
      status: coverBatches.status,
      payoutAmountStroops: coverBatches.payoutAmountStroops,
      totalLiabilityStroops: coverBatches.totalLiabilityStroops,
      evaluationTs: coverBatches.evaluationTs,
      onchainBatchId: coverBatches.onchainBatchId,
      merkleRoot: coverBatches.merkleRoot,
      thresholdMmX100: coverBatches.thresholdMmX100,
      enrollmentCount: sql<number>`count(${enrollments.id})::int`,
    })
    .from(coverBatches)
    .leftJoin(enrollments, eq(enrollments.batchId, coverBatches.id))
    .where(and(eq(coverBatches.id, batchId), isNotNull(coverBatches.onchainBatchId)))
    .groupBy(coverBatches.id)
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  const [proposalRows, resolutionRows] = await Promise.all([
    db
      .select()
      .from(oracleProposals)
      .where(eq(oracleProposals.batchId, batchId))
      .limit(1),
    db
      .select()
      .from(batchResolutions)
      .where(eq(batchResolutions.batchId, batchId))
      .limit(1),
  ]);
  const proposal = proposalRows[0];
  const resolution = resolutionRows[0];
  return {
    id: row.id,
    seasonName: row.seasonName,
    status: row.status,
    enrollmentCount: Number(row.enrollmentCount),
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    evaluationAt: row.evaluationTs.toISOString(),
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    merkleRoot: row.merkleRoot,
    thresholdMmX100: row.thresholdMmX100,
    proposal: proposal
      ? {
          rainfallMmX100: proposal.rainfallMmX100,
          observedAt: proposal.observedAt.toISOString(),
          status: proposal.status,
          txHash: proposal.txHash,
          challengeDeadline: proposal.challengeDeadline?.toISOString() ?? null,
        }
      : null,
    resolution: resolution
      ? {
          outcome: resolution.outcome,
          method: resolution.method,
          evidenceHash: resolution.evidenceHash,
          txHash: resolution.txHash,
          resolvedAt: resolution.createdAt.toISOString(),
        }
      : null,
  };
}

/** Public batch list. No wallets, no names, no phones. */
export async function getPublicBatches(db: Database, limit: number): Promise<PublicBatch[]> {
  const take = checkedLimit(limit);
  const rows = await db
    .select({
      id: coverBatches.id,
      seasonName: coverBatches.seasonName,
      status: coverBatches.status,
      payoutAmountStroops: coverBatches.payoutAmountStroops,
      totalLiabilityStroops: coverBatches.totalLiabilityStroops,
      evaluationTs: coverBatches.evaluationTs,
      onchainBatchId: coverBatches.onchainBatchId,
      merkleRoot: coverBatches.merkleRoot,
      enrollmentCount: sql<number>`count(${enrollments.id})::int`,
    })
    .from(coverBatches)
    .leftJoin(enrollments, eq(enrollments.batchId, coverBatches.id))
    .where(isNotNull(coverBatches.onchainBatchId))
    .groupBy(coverBatches.id)
    .orderBy(sql`${coverBatches.evaluationTs} desc`)
    .limit(take);
  return rows.map((row) => ({
    id: row.id,
    seasonName: row.seasonName,
    status: row.status,
    enrollmentCount: Number(row.enrollmentCount),
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    evaluationAt: row.evaluationTs.toISOString(),
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    merkleRoot: row.merkleRoot,
  }));
}
