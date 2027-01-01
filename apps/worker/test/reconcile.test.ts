import { describe, expect, it } from "vitest";
import type { OnChainBatch, PoolState } from "@shambashield/stellar";
import type {
  ClaimTotals,
  ReconcileStore,
  ReconciliationSnapshot,
} from "../src/chain/reconcile-store.ts";
import {
  reconcileKey,
  ReconcileError,
  runReconcile,
} from "../src/jobs/reconcile.ts";

const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function poolState(overrides: Partial<PoolState> = {}): PoolState {
  return {
    config: {
      admin: WALLET,
      capitalProvider: WALLET,
      pauseGuardian: WALLET,
      riskChallenger: WALLET,
      usdc: WALLET,
      oracleSigners: [],
      oracleThreshold: 2,
      challengeWindowSecs: 172_800n,
      manualGraceSecs: 604_800n,
      enrollmentPaused: false,
      openProposals: 0,
    },
    reservedLiability: 100_0000000n,
    nextBatchId: 3n,
    poolBalance: 1_000_0000000n,
    usdcFrozen: false,
    freeCapital: 900_0000000n,
    ...overrides,
  };
}

function batch(paidAmount: bigint): OnChainBatch {
  return {
    orgRef: "11".repeat(32),
    gridRef: "22".repeat(32),
    challenger: WALLET,
    batchUuid: "0c".repeat(32),
    seasonStartTs: 1_700_000_000n,
    seasonEndTs: 1_750_000_000n,
    evaluationTs: 1_760_000_000n,
    thresholdMmX100: 25_000,
    payoutAmount: 25_0000000n,
    enrollmentCount: 1,
    merkleRoot: "33".repeat(32),
    liability: 25_0000000n,
    status: "Triggered",
    proposedRainfallMmX100: null,
    proposedDataHash: null,
    proposedAt: null,
    challengeDeadline: null,
    resolvedAt: 1_760_172_901n,
    paidAmount,
  };
}

function fakeStore(totals: ClaimTotals = { paid: 50_0000000n, pending: 5_0000000n }) {
  const self = {
    totals,
    snapshots: [] as ReconciliationSnapshot[],
    loadClaimTotals: async () => self.totals,
    saveSnapshot: async (row: ReconciliationSnapshot) => {
      self.snapshots.push(row);
    },
    loadLatestSnapshot: async () => self.snapshots.at(-1) ?? null,
  };
  return self as unknown as ReconcileStore & { snapshots: ReconciliationSnapshot[] };
}

describe("reconcileKey", () => {
  it("is stable per hour", () => {
    expect(reconcileKey("2026-01-01T00")).toBe(reconcileKey("2026-01-01T00"));
    expect(reconcileKey("2026-01-01T00")).not.toBe(reconcileKey("2026-01-01T01"));
  });
});

describe("runReconcile", () => {
  it("matches when database paid equals chain paid totals", async () => {
    const store = fakeStore({ paid: 50_0000000n, pending: 5_0000000n });

    const result = await runReconcile({
      store,
      client: {
        getPoolState: async () => poolState(),
        getBatch: async (id: bigint) => batch(id === 1n ? 30_0000000n : 20_0000000n),
      },
      now: () => new Date("2026-06-02T12:00:00Z"),
    });

    expect(result).toStrictEqual({
      action: "reconciled",
      date: "2026-06-02",
      chainBalance: 1_000_0000000n,
      chainReserved: 100_0000000n,
      chainPaid: 50_0000000n,
      dbPaid: 50_0000000n,
      dbPending: 5_0000000n,
      difference: 0n,
      status: "matched",
    });
    expect(store.snapshots).toHaveLength(1);
    expect(store.snapshots[0]).toMatchObject({ date: "2026-06-02", status: "matched" });
  });

  it("flags a difference when the mirror drifts from chain", async () => {
    const store = fakeStore({ paid: 55_0000000n, pending: 0n });

    const result = await runReconcile({
      store,
      client: {
        getPoolState: async () => poolState(),
        getBatch: async () => batch(25_0000000n),
      },
      now: () => new Date("2026-06-02T12:00:00Z"),
    });

    expect(result.difference).toBe(5_0000000n);
    expect(result.status).toBe("difference");
    expect(store.snapshots[0]?.status).toBe("difference");
  });

  it("skips missing batches without failing the run", async () => {
    const store = fakeStore({ paid: 25_0000000n, pending: 0n });

    const result = await runReconcile({
      store,
      client: {
        getPoolState: async () => poolState(),
        getBatch: async (id: bigint) => (id === 1n ? batch(25_0000000n) : null),
      },
    });

    expect(result.chainPaid).toBe(25_0000000n);
    expect(result.status).toBe("matched");
  });

  it("refuses to scan past the batch cap", async () => {
    const store = fakeStore();
    let reads = 0;

    const error = await runReconcile({
      store,
      client: {
        getPoolState: async () => poolState({ nextBatchId: 10_000n }),
        getBatch: async () => {
          reads += 1;
          return batch(0n);
        },
      },
      maxBatches: 100,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReconcileError);
    expect((error as ReconcileError).code).toBe("BATCH_CAP_EXCEEDED");
    expect(reads).toBe(0);
    expect(store.snapshots).toHaveLength(0);
  });

  it("wraps chain read failures with CHAIN_READ_FAILED", async () => {
    const store = fakeStore();

    const error = await runReconcile({
      store,
      client: {
        getPoolState: async () => {
          throw new Error("rpc down");
        },
        getBatch: async () => batch(0n),
      },
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ReconcileError);
    expect((error as ReconcileError).code).toBe("CHAIN_READ_FAILED");
  });
});
