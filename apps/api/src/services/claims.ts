import { cashoutRequests, claims, coverBatches, enrollments, type Database } from "@shambashield/db";
import {
  cashoutRequestSchema,
  claimSchema,
  type CashoutRequest,
  type Claim,
} from "@shambashield/shared";
import { eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";
import { writeAuditRecord } from "./audit.ts";
import { requireOrgMember, requireOrgRole } from "./permissions.ts";

export interface ClaimDetailResult {
  claim: Claim;
  cashout: CashoutRequest | null;
}

function serializeClaim(row: typeof claims.$inferSelect): Claim {
  return claimSchema.parse({
    id: row.id,
    batchId: row.batchId,
    enrollmentId: row.enrollmentId,
    wallet: row.wallet,
    amountStroops: row.amountStroops.toString(),
    status: row.status,
    attempts: row.attempts,
    txHash: row.txHash,
    paidAt: row.paidAt === null ? null : row.paidAt.toISOString(),
    failureCode: row.failureCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

function serializeCashout(row: typeof cashoutRequests.$inferSelect): CashoutRequest {
  return cashoutRequestSchema.parse({
    id: row.id,
    claimId: row.claimId,
    provider: row.provider,
    externalId: row.externalId,
    status: row.status,
    amountLocal: row.amountLocal === null ? null : row.amountLocal.toString(),
    currency: row.currency,
    failureCode: row.failureCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

async function loadClaimBatch(db: Database, claimId: string) {
  const rows = await db
    .select({
      claim: claims,
      batchStatus: coverBatches.status,
      batchOrgId: coverBatches.orgId,
      enrollmentStatus: enrollments.status,
    })
    .from(claims)
    .innerJoin(coverBatches, eq(coverBatches.id, claims.batchId))
    .innerJoin(enrollments, eq(enrollments.id, claims.enrollmentId))
    .where(eq(claims.id, claimId))
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    throw new ApiProblem(404, "CLAIM_NOT_FOUND", "Claim not found.");
  }
  return row;
}

/** Claim detail with its cash-out request, scoped to the batch org. */
export async function getClaim(
  db: Database,
  claimId: string,
  actorUserId: string,
): Promise<ClaimDetailResult> {
  const row = await loadClaimBatch(db, claimId);
  await requireOrgMember(db, actorUserId, row.batchOrgId);
  const cashoutRows = await db
    .select()
    .from(cashoutRequests)
    .where(eq(cashoutRequests.claimId, claimId))
    .limit(1);
  const cashout = cashoutRows[0];
  return {
    claim: serializeClaim(row.claim),
    cashout: cashout === undefined ? null : serializeCashout(cashout),
  };
}

/**
 * Re-queue a failed claim for the keeper. Attempts are preserved so
 * a poison claim still escalates to exception instead of retrying
 * forever. Only org admins requeue money movement.
 */
export async function retryClaim(
  db: Database,
  claimId: string,
  actorUserId: string,
): Promise<ClaimDetailResult> {
  const row = await loadClaimBatch(db, claimId);
  await requireOrgRole(db, actorUserId, row.batchOrgId, "org_admin");
  if (row.claim.status !== "failed") {
    throw new ApiProblem(
      409,
      "CLAIM_NOT_FAILED",
      "Only a failed claim can be re-queued.",
      { status: row.claim.status },
    );
  }
  if (row.batchStatus !== "triggered") {
    throw new ApiProblem(
      409,
      "BATCH_NOT_TRIGGERED",
      "The batch is not triggered, so the keeper would skip the claim.",
      { status: row.batchStatus },
    );
  }
  if (row.enrollmentStatus !== "enrolled") {
    throw new ApiProblem(
      409,
      "ENROLLMENT_NOT_PAYABLE",
      "The enrollment is no longer payable.",
      { status: row.enrollmentStatus },
    );
  }

  const updated = await db
    .update(claims)
    .set({ status: "pending", failureCode: null, txHash: null, updatedAt: new Date() })
    .where(eq(claims.id, claimId))
    .returning();
  const next = updated[0];
  if (next === undefined) {
    throw new ApiProblem(404, "CLAIM_NOT_FOUND", "Claim not found.");
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: row.batchOrgId,
    action: "claim.retry_queued",
    entityType: "claim",
    entityId: claimId,
    metadata: { attempts: next.attempts },
  });
  return getClaim(db, claimId, actorUserId);
}
