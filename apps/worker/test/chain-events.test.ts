import { describe, expect, it } from "vitest";
import { gridRefFor, orgRefFor } from "@shambashield/shared";
import type {
  BatchCreatedEvent,
  BatchFinalizedEvent,
  BatchResolvedEvent,
  CapitalDepositedEvent,
  ClaimPaidEvent,
  ObservationChallengedEvent,
  ObservationProposedEvent,
} from "@shambashield/stellar";
import { handleContractEvent } from "../src/chain/events.ts";
import type {
  ChainSyncStore,
  NewResolution,
  UnlinkedBatch,
} from "../src/chain/store.ts";
import type { ObservationRow, ProposalRecord } from "../src/weather/store.ts";

const BATCH_ID = "00000000-0000-0000-0000-000000000001";
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function base() {
  return { ledger: 10, txHash: "a".repeat(64), version: 1 as const, ledgerClosedAt: null as string | null };
}

interface FakeSyncStore extends ChainSyncStore {
  batchesByOnchain: Map<bigint, string>;
  unlinked: UnlinkedBatch[];
  proposals: ProposalRecord[];
  resolutions: NewResolution[];
  claims: Array<{ enrollmentId: string; amountStroops: bigint; txHash: string; paidAt: Date }>;
  enrollments: Map<string, string>;
  links: Array<{ id: string; onchain: bigint }>;
  challenges: Array<{ batchId: string; deadline: Date }>;
  proposalStatuses: Array<{ batchId: string; status: string }>;
  batchStatuses: Array<{ batchId: string; status: string }>;
}

function fakeStore(): FakeSyncStore {
  const self = {
    batchesByOnchain: new Map<bigint, string>(),
    unlinked: [] as UnlinkedBatch[],
    proposals: [] as ProposalRecord[],
    resolutions: [] as NewResolution[],
    claims: [] as FakeSyncStore["claims"],
    enrollments: new Map<string, string>(),
    links: [] as FakeSyncStore["links"],
    challenges: [] as FakeSyncStore["challenges"],
    proposalStatuses: [] as FakeSyncStore["proposalStatuses"],
    batchStatuses: [] as FakeSyncStore["batchStatuses"],
    loadBatchForWeather: async () => null,
    loadObservations: async (): Promise<ObservationRow[]> => [],
    saveObservations: async () => {},
    loadProposal: async (batchId: string) =>
      self.proposals.find((row) => row.batchId === batchId) ?? null,
    saveProposal: async () => "proposal-1",
    setProposalSubmitted: async () => {},
    setProposalStatus: async (batchId: string, status: string) => {
      self.proposalStatuses.push({ batchId, status });
    },
    setBatchStatus: async (batchId: string, status: string) => {
      self.batchStatuses.push({ batchId, status });
    },
    loadBatchByOnchainId: async (onchain: bigint) => {
      const id = self.batchesByOnchain.get(onchain);
      return id ? { id } : null;
    },
    loadUnlinkedBatches: async () => [...self.unlinked],
    linkBatchOnchainId: async (id: string, onchain: bigint) => {
      self.links.push({ id, onchain });
    },
    setProposalChallenge: async (batchId: string, deadline: Date) => {
      self.challenges.push({ batchId, deadline });
    },
    recordResolution: async (row: NewResolution) => {
      self.resolutions.push(row);
    },
    findEnrollment: async (batchId: string, wallet: string) => {
      const id = self.enrollments.get(`${batchId}:${wallet}`);
      return id ? { id } : null;
    },
    confirmClaim: async (row: {
      enrollmentId: string;
      amountStroops: bigint;
      txHash: string;
      paidAt: Date;
    }) => {
      self.claims.push(row);
    },
  };
  return self as unknown as FakeSyncStore;
}

function unlinkedBatch(overrides: Partial<UnlinkedBatch> = {}): UnlinkedBatch {
  return {
    id: BATCH_ID,
    orgId: "org-1",
    gridCellId: "cell-001",
    evaluationTs: new Date("2026-04-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    merkleRoot: "33".repeat(32),
    totalLiabilityStroops: 2_500_0000000n,
    ...overrides,
  };
}

async function createdEvent(overrides: Partial<BatchCreatedEvent> = {}): Promise<BatchCreatedEvent> {
  return {
    ...base(),
    type: "batch_created",
    batchId: 7n,
    orgRef: await orgRefFor("org-1"),
    gridRef: await gridRefFor("cell-001"),
    liability: 2_500_0000000n,
    merkleRoot: "33".repeat(32),
    evaluationTs: BigInt(Math.floor(new Date("2026-04-01T00:00:00Z").getTime() / 1000)),
    thresholdMmX100: 20_000,
    ...overrides,
  };
}

describe("handleContractEvent", () => {
  it("links a batch on an exact created match", async () => {
    const store = fakeStore();
    store.unlinked.push(unlinkedBatch());
    const outcome = await handleContractEvent(await createdEvent(), { store });
    expect(outcome).toStrictEqual({ handled: true, action: "batch-linked" });
    expect(store.links).toStrictEqual([{ id: BATCH_ID, onchain: 7n }]);
  });

  it("skips created events without an exact match", async () => {
    const store = fakeStore();
    store.unlinked.push(unlinkedBatch());
    const wrongThreshold = await createdEvent({ thresholdMmX100: 21_000 });
    await expect(handleContractEvent(wrongThreshold, { store })).resolves.toStrictEqual({
      handled: false,
      reason: "unknown-batch",
    });
    expect(store.links).toStrictEqual([]);

    store.unlinked.push({ ...unlinkedBatch(), id: "00000000-0000-0000-0000-000000000002" });
    await expect(handleContractEvent(await createdEvent(), { store })).resolves.toStrictEqual({
      handled: false,
      reason: "ambiguous-batch",
    });
  });

  it("records proposal challenge deadlines", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    const event: ObservationProposedEvent = {
      ...base(),
      type: "observation_proposed",
      batchId: 7n,
      rainfallMmX100: 300,
      dataHash: "44".repeat(32),
      challengeDeadline: 1_774_000_000n,
    };
    const outcome = await handleContractEvent(event, { store });
    expect(outcome).toStrictEqual({ handled: true, action: "proposal-challenge-recorded" });
    expect(store.challenges).toStrictEqual([
      { batchId: BATCH_ID, deadline: new Date(1_774_000_000 * 1000) },
    ]);

    await expect(
      handleContractEvent({ ...event, batchId: 99n }, { store }),
    ).resolves.toStrictEqual({ handled: false, reason: "unknown-batch" });
  });

  it("marks challenged batches disputed", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    const event: ObservationChallengedEvent = {
      ...base(),
      type: "observation_challenged",
      batchId: 7n,
      reasonHash: "55".repeat(32),
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: true,
      action: "batch-disputed",
    });
    expect(store.proposalStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "challenged" }]);
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "disputed" }]);
  });

  it("finalizes batches and records oracle resolutions", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    store.proposals.push({
      id: "proposal-1",
      batchId: BATCH_ID,
      rainfallMmX100: 300,
      dataHash: "cd".repeat(32),
      observedAt: new Date("2026-04-02T00:00:00Z"),
      signatures: [],
      txHash: "b".repeat(64),
      status: "proposed",
    });
    const event: BatchFinalizedEvent = {
      ...base(),
      type: "batch_finalized",
      batchId: 7n,
      status: "Triggered",
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: true,
      action: "batch-finalized",
    });
    expect(store.proposalStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "finalized" }]);
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "triggered" }]);
    expect(store.resolutions).toStrictEqual([
      {
        batchId: BATCH_ID,
        outcome: "triggered",
        method: "oracle_finalized",
        evidenceHash: "cd".repeat(32),
        txHash: "a".repeat(64),
      },
    ]);
  });

  it("finalizes without a resolution row when no proposal exists", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    const event: BatchFinalizedEvent = {
      ...base(),
      type: "batch_finalized",
      batchId: 7n,
      status: "Expired",
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: true,
      action: "batch-finalized",
    });
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "expired" }]);
    expect(store.resolutions).toStrictEqual([]);
  });

  it("rejects finalized events with a non-final status", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    const event: BatchFinalizedEvent = {
      ...base(),
      type: "batch_finalized",
      batchId: 7n,
      status: "Proposed",
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: false,
      reason: "unexpected-status",
    });
  });

  it("resolves batches with dispute or fallback methods", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    store.proposals.push({
      id: "proposal-1",
      batchId: BATCH_ID,
      rainfallMmX100: 300,
      dataHash: "cd".repeat(32),
      observedAt: new Date("2026-04-02T00:00:00Z"),
      signatures: [],
      txHash: "b".repeat(64),
      status: "challenged",
    });
    const event: BatchResolvedEvent = {
      ...base(),
      type: "batch_resolved",
      batchId: 7n,
      status: "Triggered",
      evidenceHash: "66".repeat(32),
    };
    await handleContractEvent(event, { store });
    expect(store.resolutions).toStrictEqual([
      {
        batchId: BATCH_ID,
        outcome: "triggered",
        method: "admin_dispute",
        evidenceHash: "66".repeat(32),
        txHash: "a".repeat(64),
      },
    ]);

    const store2 = fakeStore();
    store2.batchesByOnchain.set(7n, BATCH_ID);
    await handleContractEvent(event, { store: store2 });
    expect(store2.resolutions[0]!.method).toBe("admin_fallback");
  });

  it("confirms claims with ledger time", async () => {
    const store = fakeStore();
    store.batchesByOnchain.set(7n, BATCH_ID);
    store.enrollments.set(`${BATCH_ID}:${WALLET}`, "enrollment-1");
    const event: ClaimPaidEvent = {
      ...base(),
      type: "claim_paid",
      batchId: 7n,
      wallet: WALLET,
      amount: 25_0000000n,
      leafHash: "77".repeat(32),
      ledgerClosedAt: "2026-04-03T00:00:00Z",
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: true,
      action: "claim-confirmed",
    });
    expect(store.claims).toStrictEqual([
      {
        enrollmentId: "enrollment-1",
        batchId: BATCH_ID,
        wallet: WALLET,
        amountStroops: 25_0000000n,
        txHash: "a".repeat(64),
        paidAt: new Date("2026-04-03T00:00:00Z"),
      },
    ]);

    await expect(
      handleContractEvent({ ...event, wallet: "GUNKNOWN" }, { store }),
    ).resolves.toStrictEqual({ handled: false, reason: "unknown-enrollment" });
  });

  it("ignores pool and config events", async () => {
    const store = fakeStore();
    const event: CapitalDepositedEvent = {
      ...base(),
      type: "capital_deposited",
      amount: 1n,
      freeCapital: 1n,
    };
    await expect(handleContractEvent(event, { store })).resolves.toStrictEqual({
      handled: true,
      action: "ignored",
    });
  });
});
