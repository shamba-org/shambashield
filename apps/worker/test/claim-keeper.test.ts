import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import type { OnChainBatch, StellarConfig } from "@shambashield/stellar";
import {
  claimKeeperKey,
  ClaimKeeperError,
  runClaimKeeper,
} from "../src/jobs/claim-keeper.ts";
import {
  MAX_CLAIM_ATTEMPTS,
  type ClaimKeeperStore,
  type ClaimSubmission,
  type PendingClaimant,
} from "../src/payouts/store.ts";

const BATCH_ID = "00000000-0000-0000-0000-000000000001";
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function batch(overrides = {}) {
  return {
    id: BATCH_ID,
    onchainBatchId: 7n,
    payoutAmountStroops: 25_0000000n,
    status: "triggered",
    ...overrides,
  };
}

function claimant(overrides: Partial<PendingClaimant> = {}): PendingClaimant {
  return {
    enrollmentId: "00000000-0000-0000-0000-000000000002",
    wallet: WALLET,
    leafHash: "77".repeat(32),
    proof: ["88".repeat(32)],
    attempts: 0,
    ...overrides,
  };
}

function onchainBatch(status: OnChainBatch["status"]): OnChainBatch {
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
    status,
    proposedRainfallMmX100: 12_345,
    proposedDataHash: "44".repeat(32),
    proposedAt: 1_760_000_100n,
    challengeDeadline: 1_760_172_900n,
    resolvedAt: 1_760_172_901n,
    paidAmount: 0n,
  };
}

interface FakeKeeperStore extends ClaimKeeperStore {
  attempts: Map<string, number>;
  row: ReturnType<typeof batch> | null;
  claimants: PendingClaimant[];
  submissions: ClaimSubmission[];
  failures: Array<{ enrollmentId: string; failureCode: string }>;
  exceptions: string[];
  healed: string[];
}

function fakeStore(): FakeKeeperStore {
  const self = {
    row: batch() as ReturnType<typeof batch> | null,
    claimants: [] as PendingClaimant[],
    submissions: [] as ClaimSubmission[],
    failures: [] as FakeKeeperStore["failures"],
    exceptions: [] as string[],
    healed: [] as string[],
    attempts: new Map<string, number>(),
    loadBatch: async () => self.row,
    loadPendingClaimants: async () => [...self.claimants],
    saveClaimSubmitted: async (row: ClaimSubmission) => {
      self.submissions.push(row);
    },
    recordClaimFailure: async (row: { enrollmentId: string; failureCode: string }) => {
      self.failures.push({ enrollmentId: row.enrollmentId, failureCode: row.failureCode });
      const next = (self.attempts.get(row.enrollmentId) ?? 0) + 1;
      self.attempts.set(row.enrollmentId, next);
      return next;
    },
    markEnrollmentException: async (enrollmentId: string) => {
      self.exceptions.push(enrollmentId);
    },
    healClaimPaid: async (row: { enrollmentId: string }) => {
      self.healed.push(row.enrollmentId);
    },
  };
  return self as unknown as FakeKeeperStore;
}

function deps(overrides = {}) {
  const store = fakeStore();
  const keeper = Keypair.random();
  return {
    store,
    keeper,
    client: {
      getBatch: async () => onchainBatch("Triggered"),
      isClaimed: async () => false,
    },
    config: {
      networkPassphrase: "Test SDF Network ; September 2015",
    } as StellarConfig,
    submitServer: {} as never,
    submitted: [] as Array<{ hash: string; key: string }>,
    ...overrides,
  };
}

describe("claimKeeperKey", () => {
  it("is stable per enrollment", () => {
    expect(claimKeeperKey("enr-1")).toBe(claimKeeperKey("enr-1"));
    expect(claimKeeperKey("enr-1")).not.toBe(claimKeeperKey("enr-2"));
  });
});

describe("runClaimKeeper", () => {
  it("submits one claim per pending claimant", async () => {
    const d = deps();
    d.store.claimants = [claimant(), claimant({ enrollmentId: "00000000-0000-0000-0000-000000000003" })];
    const seen: string[] = [];

    const result = await runClaimKeeper({
      store: d.store,
      client: d.client,
      config: d.config,
      keeper: d.keeper,
      submitServer: d.submitServer,
      batchId: BATCH_ID,
      buildTx: async (input) => {
        expect(input.batchId).toBe(7n);
        expect(input.sourcePublicKey).toBe(d.keeper.publicKey());
        seen.push(input.wallet);
        return "unsigned-xdr";
      },
      submitTx: async (input, submitDeps) => {
        expect(submitDeps.keypair?.publicKey()).toBe(d.keeper.publicKey());
        await submitDeps.recordHash("d".repeat(64));
        return { hash: "d".repeat(64), ledger: 10 };
      },
    });

    expect(result).toStrictEqual({ action: "swept", processed: 2, submitted: 2, healed: 0, failed: 0 });
    expect(seen).toStrictEqual([WALLET, WALLET]);
    expect(d.store.submissions).toHaveLength(2);
    expect(d.store.submissions[0]).toMatchObject({
      batchId: BATCH_ID,
      amountStroops: 25_0000000n,
      txHash: "d".repeat(64),
    });
  });

  it("heals instead of resubmitting when the leaf is claimed", async () => {
    const d = deps();
    d.store.claimants = [claimant()];
    d.client.isClaimed = async () => true;
    let builds = 0;

    const result = await runClaimKeeper({
      store: d.store,
      client: d.client,
      config: d.config,
      keeper: d.keeper,
      submitServer: d.submitServer,
      batchId: BATCH_ID,
      buildTx: async () => {
        builds += 1;
        return "unsigned-xdr";
      },
    });

    expect(result).toStrictEqual({ action: "swept", processed: 1, submitted: 0, healed: 1, failed: 0 });
    expect(builds).toBe(0);
    expect(d.store.healed).toStrictEqual([d.store.claimants[0]!.enrollmentId]);
  });

  it("records failures, keeps going, and escalates at max attempts", async () => {
    const d = deps();
    const first = claimant();
    const second = claimant({ enrollmentId: "00000000-0000-0000-0000-000000000003" });
    d.store.claimants = [first, second];
    d.store.attempts.set(first.enrollmentId, MAX_CLAIM_ATTEMPTS - 1);

    const result = await runClaimKeeper({
      store: d.store,
      client: d.client,
      config: d.config,
      keeper: d.keeper,
      submitServer: d.submitServer,
      batchId: BATCH_ID,
      buildTx: async () => {
        throw new Error("simulation failed");
      },
    });

    expect(result).toStrictEqual({ action: "swept", processed: 2, submitted: 0, healed: 0, failed: 2 });
    expect(d.store.failures).toHaveLength(2);
    expect(d.store.failures[0]).toMatchObject({
      enrollmentId: first.enrollmentId,
      failureCode: "Error",
    });
    expect(d.store.exceptions).toStrictEqual([first.enrollmentId]);
  });

  it("returns idle when nothing is pending", async () => {
    const d = deps();
    const result = await runClaimKeeper({
      store: d.store,
      client: d.client,
      config: d.config,
      keeper: d.keeper,
      submitServer: d.submitServer,
      batchId: BATCH_ID,
    });
    expect(result).toStrictEqual({ action: "idle" });
  });

  it("skips batches that are not triggered locally or on chain", async () => {
    const d = deps();

    d.store.row = null;
    await expect(
      runClaimKeeper({
        store: d.store,
        client: d.client,
        config: d.config,
        keeper: d.keeper,
        submitServer: d.submitServer,
        batchId: BATCH_ID,
      }),
    ).resolves.toStrictEqual({ action: "skipped", reason: "unknown-batch" });

    d.store.row = batch({ status: "active" });
    await expect(
      runClaimKeeper({
        store: d.store,
        client: d.client,
        config: d.config,
        keeper: d.keeper,
        submitServer: d.submitServer,
        batchId: BATCH_ID,
      }),
    ).resolves.toStrictEqual({ action: "skipped", reason: "not-triggered" });

    d.store.row = batch();
    d.client.getBatch = async () => onchainBatch("Proposed");
    await expect(
      runClaimKeeper({
        store: d.store,
        client: d.client,
        config: d.config,
        keeper: d.keeper,
        submitServer: d.submitServer,
        batchId: BATCH_ID,
      }),
    ).resolves.toStrictEqual({ action: "skipped", reason: "chain-not-triggered" });
  });

  it("wraps chain read failures with CHAIN_READ_FAILED", async () => {
    const d = deps();
    d.client.getBatch = async () => {
      throw new Error("rpc down");
    };

    const error = await runClaimKeeper({
      store: d.store,
      client: d.client,
      config: d.config,
      keeper: d.keeper,
      submitServer: d.submitServer,
      batchId: BATCH_ID,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ClaimKeeperError);
    expect((error as ClaimKeeperError).code).toBe("CHAIN_READ_FAILED");
  });
});
