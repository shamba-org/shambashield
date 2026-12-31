import { randomUUID } from "node:crypto";
import { and, eq, inArray, lt } from "drizzle-orm";
import {
  coverBatches,
  enrollments,
  opsAlerts,
  type Database,
} from "@shambashield/db";
import {
  drizzleReconcileStore,
  type ReconcileStore,
} from "./reconcile-store.ts";

export interface StalledBatch {
  id: string;
  status: string;
  evaluationTs: Date;
}

export interface OpenException {
  enrollmentId: string;
  batchId: string;
}

export interface SentAlert {
  dedupeKey: string;
  code: string;
  severity: "info" | "warning" | "critical";
  entityId: string | null;
  sentAt: Date;
}

export interface AlertStore extends ReconcileStore {
  loadStalledBatches(olderThan: Date, limit: number): Promise<StalledBatch[]>;
  loadOpenExceptions(limit: number): Promise<OpenException[]>;
  loadAlert(dedupeKey: string): Promise<SentAlert | null>;
  saveAlert(row: {
    dedupeKey: string;
    code: string;
    severity: "info" | "warning" | "critical";
    entityId: string | null;
    message: string;
    sentAt: Date;
  }): Promise<void>;
}

const OPEN_BATCH_STATUSES = ["active", "trigger_proposed", "disputed"] as const;

export function drizzleAlertStore(db: Database): AlertStore {
  const reconcile = drizzleReconcileStore(db);
  return {
    ...reconcile,

    async loadStalledBatches(olderThan: Date, limit: number): Promise<StalledBatch[]> {
      return db
        .select({
          id: coverBatches.id,
          status: coverBatches.status,
          evaluationTs: coverBatches.evaluationTs,
        })
        .from(coverBatches)
        .where(
          and(
            inArray(coverBatches.status, [...OPEN_BATCH_STATUSES]),
            lt(coverBatches.evaluationTs, olderThan),
          ),
        )
        .limit(limit);
    },

    async loadOpenExceptions(limit: number): Promise<OpenException[]> {
      return db
        .select({ enrollmentId: enrollments.id, batchId: enrollments.batchId })
        .from(enrollments)
        .where(eq(enrollments.status, "exception"))
        .limit(limit);
    },

    async loadAlert(dedupeKey: string): Promise<SentAlert | null> {
      const rows = await db
        .select({
          dedupeKey: opsAlerts.dedupeKey,
          code: opsAlerts.code,
          severity: opsAlerts.severity,
          entityId: opsAlerts.entityId,
          sentAt: opsAlerts.sentAt,
        })
        .from(opsAlerts)
        .where(eq(opsAlerts.dedupeKey, dedupeKey))
        .limit(1);
      return rows[0] ?? null;
    },

    async saveAlert(row: {
      dedupeKey: string;
      code: string;
      severity: "info" | "warning" | "critical";
      entityId: string | null;
      message: string;
      sentAt: Date;
    }): Promise<void> {
      await db
        .insert(opsAlerts)
        .values({ id: randomUUID(), ...row })
        .onConflictDoUpdate({
          target: opsAlerts.dedupeKey,
          set: {
            code: row.code,
            severity: row.severity,
            entityId: row.entityId,
            message: row.message,
            sentAt: row.sentAt,
            updatedAt: new Date(),
          },
        });
    },
  };
}
