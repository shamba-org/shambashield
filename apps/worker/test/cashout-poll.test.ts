import { describe, expect, it } from "vitest";
import type { AnchorAdapter, CashoutResult } from "../src/payouts/anchor-adapter.ts";
import type { CashoutStore, PendingCashout } from "../src/payouts/cashout-store.ts";
import {
  cashoutPollKey,
  recordCashoutReversal,
  runCashoutPoll,
} from "../src/jobs/cashout-poll.ts";

const BATCH_ID = "00000000-0000-0000-0000-000000000001";

function pending(overrides: Partial<PendingCashout> = {}): PendingCashout {
  return {
    batchId: BATCH_ID,
    claimId: "00000000-0000-0000-0000-000000000002",
    provider: "pilot-anchor",
    externalId: "ext-1",
    status: "pending",
    ...overrides,
  };
}

function fakeStore(rows: PendingCashout[] = []) {
  const self = {
    rows,
    updates: [] as Array<{ claimId: string; externalId: string; status: string }>,
    reversals: [] as string[],
    loadCashoutClaim: async () => null,
    loadCashoutByClaim: async () => null,
    saveCashoutPending: async () => {},
    saveCashoutResult: async () => {},
    loadPendingCashouts: async () => [...self.rows],
    updateCashoutStatus: async (row: { claimId: string; externalId: string; status: string }) => {
      self.updates.push(row);
      return true;
    },
    recordCashoutReversal: async (claimId: string) => {
      self.reversals.push(claimId);
      return true;
    },
  };
  return self as unknown as CashoutStore & {
    updates: Array<{ claimId: string; externalId: string; status: string }>;
    reversals: string[];
  };
}

function fakeAdapter(
  resolve: (externalId: string) => CashoutResult | Promise<CashoutResult>,
): AnchorAdapter {
  return {
    provider: "pilot-anchor",
    createCashout: async () => {
      throw new Error("not used");
    },
    getCashoutStatus: async (externalId: string) => resolve(externalId),
    verifyWebhook: () => false,
  };
}

describe("cashoutPollKey", () => {
  it("is stable per batch", () => {
    expect(cashoutPollKey("b1")).toBe(cashoutPollKey("b1"));
    expect(cashoutPollKey("b1")).not.toBe(cashoutPollKey("b2"));
  });
});

describe("runCashoutPoll", () => {
  it("stores terminal statuses and leaves pending rows alone", async () => {
    const store = fakeStore([
      pending(),
      pending({ claimId: "00000000-0000-0000-0000-000000000003", externalId: "ext-2" }),
    ]);
    const adapter = fakeAdapter((externalId) =>
      externalId === "ext-1"
        ? { externalId: "ext-1", status: "paid" }
        : { externalId: "ext-2", status: "pending" },
    );

    const result = await runCashoutPoll({ store, adapter, batchId: BATCH_ID });

    expect(result).toStrictEqual({ action: "polled", checked: 2, updated: 1, skipped: 0, errors: 0 });
    expect(store.updates).toStrictEqual([
      { claimId: "00000000-0000-0000-0000-000000000002", externalId: "ext-1", status: "paid" },
    ]);
  });

  it("skips rows without an anchor ID and survives lookup failures", async () => {
    const store = fakeStore([
      pending({ claimId: "00000000-0000-0000-0000-000000000004", externalId: null }),
      pending({ claimId: "00000000-0000-0000-0000-000000000005", externalId: "ext-boom" }),
      pending({ claimId: "00000000-0000-0000-0000-000000000006", externalId: "ext-3" }),
    ]);
    const adapter = fakeAdapter((externalId) => {
      if (externalId === "ext-boom") {
        throw new Error("anchor timeout");
      }
      return { externalId, status: "failed" };
    });

    const result = await runCashoutPoll({ store, adapter, batchId: BATCH_ID });

    expect(result).toStrictEqual({ action: "polled", checked: 1, updated: 1, skipped: 1, errors: 1 });
    expect(store.updates).toHaveLength(1);
  });

  it("returns idle when nothing is pending", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter(() => ({ externalId: "ext-1", status: "paid" }));
    await expect(runCashoutPoll({ store, adapter, batchId: BATCH_ID })).resolves.toStrictEqual({
      action: "idle",
    });
  });

  it("records anchor reversals without overwriting the row status", async () => {
    const store = fakeStore([pending()]);
    const adapter = fakeAdapter((externalId) => ({ externalId, status: "reversed" }));

    const result = await runCashoutPoll({ store, adapter, batchId: BATCH_ID });

    expect(result).toStrictEqual({ action: "polled", checked: 1, updated: 1, skipped: 0, errors: 0 });
    expect(store.reversals).toStrictEqual(["00000000-0000-0000-0000-000000000002"]);
    expect(store.updates).toStrictEqual([]);
  });
});

describe("recordCashoutReversal", () => {
  it("delegates to the store and reports whether a row moved", async () => {
    const store = fakeStore();
    await expect(
      recordCashoutReversal({ store, claimId: "claim-1" }),
    ).resolves.toBe(true);
    expect(store.reversals).toStrictEqual(["claim-1"]);
  });
});
