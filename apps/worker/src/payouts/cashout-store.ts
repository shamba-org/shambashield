import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  WEBHOOK_EVENTS_MAX_ROWS,
  cashoutRequests,
  claims,
  enrollments,
  farmers,
  purgeExpiredWebhookEvents,
  trimWebhookEvents,
  webhookEvents,
  type Database,
} from "@shambashield/db";
import { allowedPreviousStatuses } from "./status.ts";

export interface CashoutClaim {
  claimId: string;
  wallet: string;
  amountStroops: bigint;
  claimStatus: string;
  phoneHash: string;
}

export interface CashoutRow {
  claimId: string;
  provider: string;
  externalId: string | null;
  status: string;
}

export interface PendingCashout extends CashoutRow {
  batchId: string;
}

export interface CashoutStore {
  loadCashoutClaim(claimId: string): Promise<CashoutClaim | null>;
  loadCashoutByClaim(claimId: string): Promise<CashoutRow | null>;
  saveCashoutPending(claimId: string, provider: string): Promise<void>;
  saveCashoutResult(row: {
    claimId: string;
    externalId: string;
    status: "pending" | "paid" | "failed";
    failureCode?: string;
  }): Promise<void>;
  loadPendingCashouts(batchId: string, limit: number): Promise<PendingCashout[]>;
  updateCashoutStatus(row: {
    claimId: string;
    externalId: string;
    status: "pending" | "paid" | "failed";
  }): Promise<boolean>;
  recordCashoutReversal(claimId: string): Promise<boolean>;
  recordWebhookSignature(
    provider: string,
    signatureHash: string,
    expiresAt: Date,
    now?: Date,
  ): Promise<boolean>;
}

export interface CashoutStoreOptions {
  maxWebhookEvents?: number;
}

export function drizzleCashoutStore(
  db: Database,
  options: CashoutStoreOptions = {},
): CashoutStore {
  const maxWebhookEvents = options.maxWebhookEvents ?? WEBHOOK_EVENTS_MAX_ROWS;
  return {
    async loadCashoutClaim(claimId: string): Promise<CashoutClaim | null> {
      const rows = await db
        .select({
          claimId: claims.id,
          wallet: claims.wallet,
          amountStroops: claims.amountStroops,
          claimStatus: claims.status,
          phoneHash: farmers.phoneHash,
        })
        .from(claims)
        .innerJoin(enrollments, eq(enrollments.id, claims.enrollmentId))
        .innerJoin(farmers, eq(farmers.id, enrollments.farmerId))
        .where(eq(claims.id, claimId))
        .limit(1);
      return rows[0] ?? null;
    },

    async loadCashoutByClaim(claimId: string): Promise<CashoutRow | null> {
      const rows = await db
        .select({
          claimId: cashoutRequests.claimId,
          provider: cashoutRequests.provider,
          externalId: cashoutRequests.externalId,
          status: cashoutRequests.status,
        })
        .from(cashoutRequests)
        .where(eq(cashoutRequests.claimId, claimId))
        .limit(1);
      return rows[0] ?? null;
    },

    async saveCashoutPending(claimId: string, provider: string): Promise<void> {
      await db
        .insert(cashoutRequests)
        .values({ id: randomUUID(), claimId, provider, status: "pending" })
        .onConflictDoNothing({ target: cashoutRequests.claimId });
    },

    async saveCashoutResult(row: {
      claimId: string;
      externalId: string;
      status: "pending" | "paid" | "failed";
      failureCode?: string;
    }): Promise<void> {
      await db
        .update(cashoutRequests)
        .set({
          externalId: row.externalId,
          status: row.status,
          failureCode: row.failureCode ?? null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(cashoutRequests.claimId, row.claimId),
            inArray(cashoutRequests.status, ["pending", "failed"]),
          ),
        );
    },

    async loadPendingCashouts(batchId: string, limit: number): Promise<PendingCashout[]> {
      return db
        .select({
          batchId: claims.batchId,
          claimId: cashoutRequests.claimId,
          provider: cashoutRequests.provider,
          externalId: cashoutRequests.externalId,
          status: cashoutRequests.status,
        })
        .from(cashoutRequests)
        .innerJoin(claims, eq(claims.id, cashoutRequests.claimId))
        .where(and(eq(claims.batchId, batchId), eq(cashoutRequests.status, "pending")))
        .limit(limit);
    },

    async updateCashoutStatus(row: {
      claimId: string;
      externalId: string;
      status: "pending" | "paid" | "failed";
    }): Promise<boolean> {
      const rows = await db
        .update(cashoutRequests)
        .set({ externalId: row.externalId, status: row.status, updatedAt: new Date() })
        .where(
          and(
            eq(cashoutRequests.claimId, row.claimId),
            eq(cashoutRequests.externalId, row.externalId),
            inArray(cashoutRequests.status, allowedPreviousStatuses(row.status)),
          ),
        )
        .returning({ claimId: cashoutRequests.claimId });
      return rows.length > 0;
    },

    async recordCashoutReversal(claimId: string): Promise<boolean> {
      const rows = await db
        .update(cashoutRequests)
        .set({ status: "reversed", updatedAt: new Date() })
        .where(and(eq(cashoutRequests.claimId, claimId), eq(cashoutRequests.status, "paid")))
        .returning({ claimId: cashoutRequests.claimId });
      // The claim row is untouched on purpose: a reversed cash-out
      // never reopens the on-chain claim for a second cash-out.
      return rows.length > 0;
    },

    async recordWebhookSignature(
      provider: string,
      signatureHash: string,
      expiresAt: Date,
      now: Date = new Date(),
    ): Promise<boolean> {
      await purgeExpiredWebhookEvents(db, now);
      const rows = await db
        .insert(webhookEvents)
        .values({ id: randomUUID(), provider, signatureHash, expiresAt })
        .onConflictDoNothing({
          target: [webhookEvents.provider, webhookEvents.signatureHash],
        })
        .returning({ id: webhookEvents.id });
      await trimWebhookEvents(db, maxWebhookEvents, rows[0]?.id);
      return rows.length > 0;
    },
  };
}
