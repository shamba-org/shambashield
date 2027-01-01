import { describe, expect, it } from "vitest";
import type { AnchorAdapter, CashoutResult } from "../src/payouts/anchor-adapter.ts";
import type {
  CashoutClaim,
  CashoutRow,
  CashoutStore,
} from "../src/payouts/cashout-store.ts";
import { mapAnchorStatus } from "../src/payouts/status.ts";
import {
  cashoutSubmitKey,
  CashoutSubmitError,
  runCashoutSubmit,
} from "../src/jobs/cashout-submit.ts";

const CLAIM_ID = "00000000-0000-0000-0000-000000000001";
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function claim(overrides: Partial<CashoutClaim> = {}): CashoutClaim {
  return {
    claimId: CLAIM_ID,
    wallet: WALLET,
    amountStroops: 25_0000000n,
    claimStatus: "confirmed",
    phoneHash: "ph".repeat(32),
    ...overrides,
  };
}

function fakeStore() {
  const self = {
    claimRow: claim() as CashoutClaim | null,
    rows: new Map<string, CashoutRow>(),
    pendingCalls: 0,
    loadCashoutClaim: async () => self.claimRow,
    loadCashoutByClaim: async (claimId: string) => self.rows.get(claimId) ?? null,
    saveCashoutPending: async (claimId: string, provider: string) => {
      self.pendingCalls += 1;
      if (!self.rows.has(claimId)) {
        self.rows.set(claimId, { claimId, provider, externalId: null, status: "pending" });
      }
    },
    saveCashoutResult: async (row: {
      claimId: string;
      externalId: string;
      status: "pending" | "paid" | "failed";
    }) => {
      const prev = self.rows.get(row.claimId);
      self.rows.set(row.claimId, {
        claimId: row.claimId,
        provider: prev?.provider ?? "pilot-anchor",
        externalId: row.externalId,
        status: row.status,
      });
    },
    loadPendingCashouts: async () => [],
    updateCashoutStatus: async () => true,
    recordCashoutReversal: async () => false,
    recordWebhookSignature: async () => true,
  };
  return self as unknown as CashoutStore & {
    claimRow: CashoutClaim | null;
    rows: Map<string, CashoutRow>;
    pendingCalls: number;
  };
}

function fakeAdapter(result?: CashoutResult, error?: Error): AnchorAdapter & { calls: number } {
  const self = {
    provider: "pilot-anchor",
    calls: 0,
    createCashout: async () => {
      self.calls += 1;
      if (error) {
        throw error;
      }
      return result ?? { externalId: "ext-1", status: "pending" as const };
    },
    getCashoutStatus: async () => {
      throw new Error("not used");
    },
    verifyWebhook: () => false,
  };
  return self;
}

describe("cashoutSubmitKey", () => {
  it("is stable per claim", () => {
    expect(cashoutSubmitKey("c1")).toBe(cashoutSubmitKey("c1"));
    expect(cashoutSubmitKey("c1")).not.toBe(cashoutSubmitKey("c2"));
  });
});

describe("mapAnchorStatus", () => {
  it("maps provider spellings to stored statuses", () => {
    expect(mapAnchorStatus("processing")).toBe("pending");
    expect(mapAnchorStatus("COMPLETED")).toBe("paid");
    expect(mapAnchorStatus("declined")).toBe("failed");
    expect(mapAnchorStatus("refunded")).toBe("reversed");
  });

  it("throws on unknown status text", () => {
    expect(() => mapAnchorStatus("mystery")).toThrow(RangeError);
  });
});

describe("runCashoutSubmit", () => {
  it("creates one cash-out for a confirmed claim", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter({ externalId: "ext-1", status: "pending" });

    const result = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID });

    expect(result).toStrictEqual({ action: "created", externalId: "ext-1", status: "pending" });
    expect(adapter.calls).toBe(1);
    expect(store.rows.get(CLAIM_ID)).toStrictEqual({
      claimId: CLAIM_ID,
      provider: "pilot-anchor",
      externalId: "ext-1",
      status: "pending",
    });
  });

  it("returns the stored row on reruns without calling the anchor", async () => {
    const store = fakeStore();
    store.rows.set(CLAIM_ID, {
      claimId: CLAIM_ID,
      provider: "pilot-anchor",
      externalId: "ext-1",
      status: "paid",
    });
    const adapter = fakeAdapter();

    const result = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID });

    expect(result).toStrictEqual({
      action: "already-submitted",
      externalId: "ext-1",
      status: "paid",
    });
    expect(adapter.calls).toBe(0);
  });

  it("retries failed rows and pending rows without an anchor ID", async () => {
    const store = fakeStore();
    store.rows.set(CLAIM_ID, {
      claimId: CLAIM_ID,
      provider: "pilot-anchor",
      externalId: "ext-0",
      status: "failed",
    });
    const adapter = fakeAdapter({ externalId: "ext-1", status: "paid" });

    const retried = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID });
    expect(retried).toMatchObject({ action: "created", status: "paid" });
    expect(adapter.calls).toBe(1);

    store.rows.set(CLAIM_ID, {
      claimId: CLAIM_ID,
      provider: "pilot-anchor",
      externalId: null,
      status: "pending",
    });
    const resumed = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID });
    expect(resumed).toMatchObject({ action: "created" });
    expect(adapter.calls).toBe(2);
  });

  it("records anchor declines as failed without throwing", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter({ externalId: "ext-9", status: "failed" });

    const result = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID });

    expect(result).toStrictEqual({ action: "failed", failureCode: "ANCHOR_DECLINED" });
    expect(store.rows.get(CLAIM_ID)?.status).toBe("failed");
  });

  it("skips unknown and unconfirmed claims", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter();

    store.claimRow = null;
    await expect(runCashoutSubmit({ store, adapter, claimId: CLAIM_ID })).resolves.toStrictEqual({
      action: "skipped",
      reason: "unknown-claim",
    });

    store.claimRow = claim({ claimStatus: "submitted" });
    await expect(runCashoutSubmit({ store, adapter, claimId: CLAIM_ID })).resolves.toStrictEqual({
      action: "skipped",
      reason: "claim-not-confirmed",
    });
    expect(adapter.calls).toBe(0);
  });

  it("treats a reversed create response as an adapter failure", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter({ externalId: "ext-1", status: "reversed" });

    const error = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(CashoutSubmitError);
    expect((error as CashoutSubmitError).code).toBe("ADAPTER_FAILED");
    expect(store.rows.get(CLAIM_ID)).toMatchObject({ status: "pending", externalId: null });
  });

  it("wraps adapter failures with ADAPTER_FAILED", async () => {
    const store = fakeStore();
    const adapter = fakeAdapter(undefined, new Error("anchor down"));

    const error = await runCashoutSubmit({ store, adapter, claimId: CLAIM_ID }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(CashoutSubmitError);
    expect((error as CashoutSubmitError).code).toBe("ADAPTER_FAILED");
    // The pending row stays so the next run retries the anchor call.
    expect(store.rows.get(CLAIM_ID)).toMatchObject({ status: "pending", externalId: null });
  });
});
