import { describe, expect, it } from "vitest";
import type { PoolState } from "@shambashield/stellar";
import type {
  AlertStore,
  OpenException,
  SentAlert,
  StalledBatch,
} from "../src/chain/alert-store.ts";
import type { ReconciliationSnapshot } from "../src/chain/reconcile-store.ts";
import type { OpsAlertInput } from "../src/lib/alerts.ts";
import {
  alertUnresolvedKey,
  AlertUnresolvedError,
  parseStroops,
  runAlertUnresolved,
} from "../src/jobs/alert-unresolved.ts";

const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const NOW = new Date("2026-06-02T12:00:00Z");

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
    nextBatchId: 1n,
    poolBalance: 1_000_0000000n,
    usdcFrozen: false,
    freeCapital: 900_0000000n,
    ...overrides,
  };
}

function snapshot(overrides: Partial<ReconciliationSnapshot> = {}): ReconciliationSnapshot {
  return {
    date: "2026-06-02",
    chainBalance: 1_000_0000000n,
    chainReserved: 100_0000000n,
    dbPaid: 50_0000000n,
    dbPending: 0n,
    difference: 0n,
    status: "matched",
    ...overrides,
  };
}

function fakeStore() {
  const self = {
    latest: snapshot() as ReconciliationSnapshot | null,
    stalled: [] as StalledBatch[],
    exceptions: [] as OpenException[],
    alerts: new Map<string, SentAlert>(),
    loadClaimTotals: async () => ({ paid: 0n, pending: 0n }),
    saveSnapshot: async () => {},
    loadLatestSnapshot: async () => self.latest,
    loadStalledBatches: async () => [...self.stalled],
    loadOpenExceptions: async () => [...self.exceptions],
    loadAlert: async (dedupeKey: string) => self.alerts.get(dedupeKey) ?? null,
    saveAlert: async (row: {
      dedupeKey: string;
      code: string;
      severity: "info" | "warning" | "critical";
      entityId: string | null;
      message: string;
      sentAt: Date;
    }) => {
      self.alerts.set(row.dedupeKey, {
        dedupeKey: row.dedupeKey,
        code: row.code,
        severity: row.severity,
        entityId: row.entityId,
        sentAt: row.sentAt,
      });
    },
  };
  return self as unknown as AlertStore & {
    latest: ReconciliationSnapshot | null;
    stalled: StalledBatch[];
    exceptions: OpenException[];
    alerts: Map<string, SentAlert>;
  };
}

function accountServer(balance: string) {
  return {
    getAccount: async () => ({ balances: [{ assetType: "native", balance }] }) as never,
  };
}

function deps(overrides = {}) {
  const store = fakeStore();
  const sent: OpsAlertInput[] = [];
  return {
    store,
    sent,
    base: {
      store,
      client: { getPoolState: async () => poolState() },
      accountServer: accountServer("100.0000000"),
      keeperAddress: WALLET,
      sendAlert: async (alert: OpsAlertInput) => {
        sent.push(alert);
      },
      now: () => NOW,
      ...overrides,
    },
  };
}

describe("alertUnresolvedKey", () => {
  it("is stable per batch and state", () => {
    expect(alertUnresolvedKey("b1", "active")).toBe(alertUnresolvedKey("b1", "active"));
    expect(alertUnresolvedKey("b1", "active")).not.toBe(alertUnresolvedKey("b1", "disputed"));
  });
});

describe("parseStroops", () => {
  it("parses Horizon balances without float math", () => {
    expect(parseStroops("100.0000000")).toBe(100_0000000n);
    expect(parseStroops("4.9999999")).toBe(4_9999999n);
    expect(parseStroops("7")).toBe(7_0000000n);
    expect(parseStroops("0.5")).toBe(5000000n);
  });

  it("rejects malformed balances", () => {
    expect(() => parseStroops("abc")).toThrow(RangeError);
    expect(() => parseStroops("1.12345678")).toThrow(RangeError);
  });
});

describe("runAlertUnresolved", () => {
  it("stays quiet when nothing fires", async () => {
    const d = deps();
    const result = await runAlertUnresolved(d.base);
    expect(result).toStrictEqual({ action: "checked", sent: 0, suppressed: 0, codes: [] });
    expect(d.sent).toHaveLength(0);
  });

  it("fires every condition once", async () => {
    const d = deps();
    d.store.latest = snapshot({ status: "difference", difference: 5_0000000n });
    d.store.stalled = [
      { id: "batch-1", status: "disputed", evaluationTs: new Date("2026-05-01T00:00:00Z") },
    ];
    d.store.exceptions = [{ enrollmentId: "enr-1", batchId: "batch-1" }];
    d.base.client = { getPoolState: async () => poolState({ usdcFrozen: true }) };
    d.base.accountServer = accountServer("1.0000000");

    const result = await runAlertUnresolved(d.base);

    expect(result.sent).toBe(5);
    expect(result.suppressed).toBe(0);
    expect(result.codes).toStrictEqual([
      "RECONCILE_DIFFERENCE",
      "USDC_FROZEN",
      "KEEPER_XLM_LOW",
      "BATCH_STALLED",
      "CLAIM_EXCEPTION",
    ]);
    expect(d.sent.find((alert) => alert.code === "KEEPER_XLM_LOW")?.severity).toBe("critical");
  });

  it("suppresses resends inside the cooldown and resends after", async () => {
    const d = deps();
    d.store.latest = snapshot({ status: "difference", difference: 1n });

    const first = await runAlertUnresolved(d.base);
    expect(first.sent).toBe(1);

    const second = await runAlertUnresolved(d.base);
    expect(second).toMatchObject({ sent: 0, suppressed: 1 });

    d.base.now = () => new Date(NOW.getTime() + 25 * 3_600_000);
    const third = await runAlertUnresolved(d.base);
    expect(third).toMatchObject({ sent: 1, suppressed: 0 });
  });

  it("wraps chain read failures with CHAIN_READ_FAILED", async () => {
    const d = deps();
    d.base.client = {
      getPoolState: async () => {
        throw new Error("rpc down");
      },
    };

    const error = await runAlertUnresolved(d.base).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AlertUnresolvedError);
    expect((error as AlertUnresolvedError).code).toBe("CHAIN_READ_FAILED");
  });
});
