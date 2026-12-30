import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import {
  claims,
  dailyReconciliations,
  type Database,
} from "@shambashield/db";

export interface ClaimTotals {
  paid: bigint;
  pending: bigint;
}

export interface ReconciliationSnapshot {
  date: string;
  chainBalance: bigint;
  chainReserved: bigint;
  dbPaid: bigint;
  dbPending: bigint;
  difference: bigint;
  status: "matched" | "difference";
}

export interface ReconcileStore {
  loadClaimTotals(): Promise<ClaimTotals>;
  saveSnapshot(row: ReconciliationSnapshot): Promise<void>;
  loadLatestSnapshot(): Promise<ReconciliationSnapshot | null>;
}

export function drizzleReconcileStore(db: Database): ReconcileStore {
  return {
    async loadClaimTotals(): Promise<ClaimTotals> {
      // sum(bigint) returns numeric, which node-pg parses as text.
      // Stroop totals fit in int64, so BigInt() is exact.
      const paidRows = await db
        .select({ total: sql<string | null>`sum(${claims.amountStroops})` })
        .from(claims)
        .where(eq(claims.status, "confirmed"));
      const pendingRows = await db
        .select({ total: sql<string | null>`sum(${claims.amountStroops})` })
        .from(claims)
        .where(inArray(claims.status, ["pending", "submitted"]));
      return {
        paid: BigInt(paidRows[0]?.total ?? 0),
        pending: BigInt(pendingRows[0]?.total ?? 0),
      };
    },

    async saveSnapshot(row: ReconciliationSnapshot): Promise<void> {
      await db
        .insert(dailyReconciliations)
        .values({ id: randomUUID(), ...row })
        .onConflictDoUpdate({
          target: dailyReconciliations.date,
          set: {
            chainBalance: row.chainBalance,
            chainReserved: row.chainReserved,
            dbPaid: row.dbPaid,
            dbPending: row.dbPending,
            difference: row.difference,
            status: row.status,
          },
        });
    },

    async loadLatestSnapshot(): Promise<ReconciliationSnapshot | null> {
      const rows = await db
        .select({
          date: dailyReconciliations.date,
          chainBalance: dailyReconciliations.chainBalance,
          chainReserved: dailyReconciliations.chainReserved,
          dbPaid: dailyReconciliations.dbPaid,
          dbPending: dailyReconciliations.dbPending,
          difference: dailyReconciliations.difference,
          status: dailyReconciliations.status,
        })
        .from(dailyReconciliations)
        .orderBy(sql`${dailyReconciliations.date} desc`)
        .limit(1);
      return rows[0] ?? null;
    },
  };
}
