import {
  cashoutRequests,
  chainCursor,
  claims,
  coverBatches,
  dailyReconciliations,
  enrollments,
  opsAlerts,
  type Database,
} from "@shambashield/db";
import {
  ContractReadError,
  type CoverPoolClient,
  type PoolState,
} from "@shambashield/stellar";
import { count, desc, eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";

export interface OpsHealthResult {
  network: string;
  chain: {
    configured: boolean;
    poolBalance: string | null;
    reservedLiability: string | null;
    freeCapital: string | null;
    usdcFrozen: boolean | null;
    nextBatchId: string | null;
    openProposals: number | null;
    enrollmentPaused: boolean | null;
  };
  sync: {
    lastLedger: string;
    lastEventCursor: string | null;
    updatedAt: string | null;
  } | null;
  queues: {
    pendingClaims: number;
    failedClaims: number;
    pendingCashouts: number;
    openExceptions: number;
    openBatches: number;
  };
}

export interface OpsExceptionsResult {
  enrollments: Array<{ enrollmentId: string; batchId: string; wallet: string }>;
  claims: Array<{ claimId: string; batchId: string; failureCode: string | null; attempts: number }>;
  cashouts: Array<{ claimId: string; provider: string; failureCode: string | null }>;
}

export interface OpsReconciliationResult {
  snapshots: Array<{
    date: string;
    chainBalance: string;
    chainReserved: string;
    dbPaid: string;
    dbPending: string;
    difference: string;
    status: "matched" | "difference";
  }>;
  alerts: Array<{
    code: string;
    severity: "info" | "warning" | "critical";
    entityId: string | null;
    sentAt: string;
  }>;
}

const MAX_LIST_LIMIT = 100;

function checkedLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw new ApiProblem(400, "INVALID_LIMIT", "Limit must be between 1 and 100.");
  }
  return limit;
}

async function countClaims(db: Database, status: "pending" | "failed"): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(claims)
    .where(eq(claims.status, status));
  return Number(rows[0]?.total ?? 0);
}

/** Pool, sync, and queue health for operations. Caller must be ops-gated. */
export async function getOpsHealth(
  db: Database,
  network: string,
  poolClient: Pick<CoverPoolClient, "getPoolState"> | null,
): Promise<OpsHealthResult> {
  let pool: PoolState | null = null;
  if (poolClient) {
    try {
      pool = await poolClient.getPoolState();
    } catch (error) {
      if (error instanceof ContractReadError && error.code === "RPC_ERROR") {
        throw new ApiProblem(502, "CHAIN_RPC_ERROR", error.message);
      }
      throw error;
    }
  }

  const cursors = await db
    .select()
    .from(chainCursor)
    .where(eq(chainCursor.network, network))
    .orderBy(desc(chainCursor.updatedAt))
    .limit(1);
  const cursor = cursors[0];

  const [pendingClaims, failedClaims, pendingCashouts, openExceptions, openBatches] =
    await Promise.all([
      countClaims(db, "pending"),
      countClaims(db, "failed"),
      db
        .select({ total: count() })
        .from(cashoutRequests)
        .where(eq(cashoutRequests.status, "pending"))
        .then((rows) => Number(rows[0]?.total ?? 0)),
      db
        .select({ total: count() })
        .from(enrollments)
        .where(eq(enrollments.status, "exception"))
        .then((rows) => Number(rows[0]?.total ?? 0)),
      db
        .select({ total: count() })
        .from(coverBatches)
        .where(eq(coverBatches.status, "active"))
        .then((rows) => Number(rows[0]?.total ?? 0)),
    ]);

  return {
    network,
    chain: {
      configured: pool !== null,
      poolBalance: pool?.poolBalance.toString() ?? null,
      reservedLiability: pool?.reservedLiability.toString() ?? null,
      freeCapital: pool?.freeCapital.toString() ?? null,
      usdcFrozen: pool?.usdcFrozen ?? null,
      nextBatchId: pool?.nextBatchId.toString() ?? null,
      openProposals: pool?.config.openProposals ?? null,
      enrollmentPaused: pool?.config.enrollmentPaused ?? null,
    },
    sync:
      cursor === undefined
        ? null
        : {
            lastLedger: cursor.lastLedger.toString(),
            lastEventCursor: cursor.lastEventCursor,
            updatedAt: cursor.updatedAt.toISOString(),
          },
    queues: { pendingClaims, failedClaims, pendingCashouts, openExceptions, openBatches },
  };
}

/** Open payout exceptions across enrollments, claims, and cash-outs. */
export async function getOpsExceptions(
  db: Database,
  limit: number,
): Promise<OpsExceptionsResult> {
  const take = checkedLimit(limit);
  const [enrollmentRows, claimRows, cashoutRows] = await Promise.all([
    db
      .select({
        enrollmentId: enrollments.id,
        batchId: enrollments.batchId,
        wallet: enrollments.payoutAddress,
      })
      .from(enrollments)
      .where(eq(enrollments.status, "exception"))
      .limit(take),
    db
      .select({
        claimId: claims.id,
        batchId: claims.batchId,
        failureCode: claims.failureCode,
        attempts: claims.attempts,
      })
      .from(claims)
      .where(eq(claims.status, "failed"))
      .limit(take),
    db
      .select({
        claimId: cashoutRequests.claimId,
        provider: cashoutRequests.provider,
        failureCode: cashoutRequests.failureCode,
      })
      .from(cashoutRequests)
      .where(eq(cashoutRequests.status, "failed"))
      .limit(take),
  ]);
  return { enrollments: enrollmentRows, claims: claimRows, cashouts: cashoutRows };
}

/** Latest reconciliation snapshots with the recent alert trail. */
export async function getOpsReconciliation(
  db: Database,
  limit: number,
): Promise<OpsReconciliationResult> {
  const take = checkedLimit(limit);
  const [snapshots, alerts] = await Promise.all([
    db
      .select()
      .from(dailyReconciliations)
      .orderBy(desc(dailyReconciliations.date))
      .limit(take),
    db.select().from(opsAlerts).orderBy(desc(opsAlerts.sentAt)).limit(take),
  ]);
  return {
    snapshots: snapshots.map((row) => ({
      date: row.date,
      chainBalance: row.chainBalance.toString(),
      chainReserved: row.chainReserved.toString(),
      dbPaid: row.dbPaid.toString(),
      dbPending: row.dbPending.toString(),
      difference: row.difference.toString(),
      status: row.status,
    })),
    alerts: alerts.map((row) => ({
      code: row.code,
      severity: row.severity,
      entityId: row.entityId,
      sentAt: row.sentAt.toISOString(),
    })),
  };
}
