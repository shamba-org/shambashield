import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import type {
  FinalizeTxInput,
  OnChainBatch,
  OnChainBatchStatus,
  StellarConfig,
} from "@shambashield/stellar";
import type { ChainSubmitInput } from "../src/chain/submit.ts";
import { runFinalizeReady } from "../src/jobs/finalize-ready.ts";
import type { BatchWeatherInput, ProposalStore } from "../src/weather/store.ts";

const TEST_SECRET = "SAYG3KS57F7UWZYKJZUPISH5MIHL57DTXKYPZCWGXVVMNQLAHLV4N2Q4";
const KEEPER = Keypair.fromSecret(TEST_SECRET).publicKey();
const CONTRACT_ID = "CAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQTCQKRMFYYDENBWHA5DYPSBFLM";
const BATCH_ID = "00000000-0000-0000-0000-000000000001";
const NOW = new Date("2026-04-10T00:00:00Z");

function batchFixture(): BatchWeatherInput {
  return {
    id: BATCH_ID,
    onchainBatchId: 7n,
    gridCellId: "cell-001",
    timezone: "Africa/Dar_es_Salaam",
    seasonStart: new Date("2026-03-01T00:00:00+03:00"),
    seasonEnd: new Date("2026-03-03T23:59:59+03:00"),
    evaluationTs: new Date("2026-04-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    status: "trigger_proposed",
  };
}

function onchainBatch(status: OnChainBatchStatus, challengeDeadline: bigint | null): OnChainBatch {
  return {
    orgRef: "11".repeat(32),
    gridRef: "22".repeat(32),
    challenger: KEEPER,
    batchUuid: "0c".repeat(32),
    seasonStartTs: 1n,
    seasonEndTs: 2n,
    evaluationTs: 3n,
    thresholdMmX100: 20_000,
    payoutAmount: 25_0000000n,
    enrollmentCount: 100,
    merkleRoot: "33".repeat(32),
    liability: 2_500_0000000n,
    status,
    proposedRainfallMmX100: 300,
    proposedDataHash: "cd".repeat(32),
    proposedAt: 4n,
    challengeDeadline,
    resolvedAt: null,
    paidAmount: 0n,
  };
}

interface FakeStore extends ProposalStore {
  proposalStatuses: Array<{ batchId: string; status: string }>;
  batchStatuses: Array<{ batchId: string; status: string }>;
}

function fakeStore(): FakeStore {
  const proposalStatuses: FakeStore["proposalStatuses"] = [];
  const batchStatuses: FakeStore["batchStatuses"] = [];
  return {
    proposalStatuses,
    batchStatuses,
    loadBatchForWeather: async () => batchFixture(),
    loadObservations: async () => [],
    saveObservations: async () => {},
    loadProposal: async () => null,
    saveProposal: async () => "proposal-1",
    setProposalSubmitted: async () => {},
    setProposalStatus: async (batchId, status) => {
      proposalStatuses.push({ batchId, status });
    },
    setBatchStatus: async (batchId, status) => {
      batchStatuses.push({ batchId, status });
    },
  };
}

function stellarConfig(): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://example.invalid",
    networkPassphrase: "Test SDF Network ; September 2015",
    coverPoolContractId: CONTRACT_ID,
    usdcSacAddress: "CBAPF535S32EMQDC7BOO5JB7ETE7J4TKS5L5A62O7Q27WFQCSB5NOV7V",
  };
}

const PAST = BigInt(Math.floor(new Date("2026-04-09T00:00:00Z").getTime() / 1000));
const FUTURE = BigInt(Math.floor(new Date("2026-04-11T00:00:00Z").getTime() / 1000));

describe("runFinalizeReady", () => {
  it("finalizes a proposed batch past its deadline", async () => {
    const store = fakeStore();
    const reads = [
      onchainBatch("Proposed", PAST),
      { ...onchainBatch("Proposed", PAST), status: "Triggered" as const },
    ];
    let builtInput: FinalizeTxInput | null = null;
    let submitted: ChainSubmitInput | null = null;
    const result = await runFinalizeReady(BATCH_ID, {
      store,
      poolClient: {
        getBatch: async () => reads.shift() ?? null,
      },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      buildFinalizeTx: (async (input: FinalizeTxInput) => {
        builtInput = input;
        return "UNSIGNED-XDR";
      }) as never,
      submitTx: (async (input: ChainSubmitInput) => {
        submitted = input;
        return { hash: "e".repeat(64), ledger: 11 };
      }) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({
      finalized: true,
      reason: null,
      txHash: "e".repeat(64),
      status: "Triggered",
    });
    expect(builtInput).toStrictEqual({ batchId: 7n, sourcePublicKey: KEEPER });
    expect(submitted).toMatchObject({ kind: "finalize-batch", unsignedXdr: "UNSIGNED-XDR" });
    expect(store.proposalStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "finalized" }]);
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "triggered" }]);
  });

  it("mirrors an expired outcome", async () => {
    const store = fakeStore();
    const reads = [
      onchainBatch("Proposed", PAST),
      { ...onchainBatch("Proposed", PAST), status: "Expired" as const },
    ];
    const result = await runFinalizeReady(BATCH_ID, {
      store,
      poolClient: {
        getBatch: async () => reads.shift() ?? null,
      },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      buildFinalizeTx: (async () => "UNSIGNED-XDR") as never,
      submitTx: (async () => ({ hash: "e".repeat(64), ledger: 11 })) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ finalized: true, status: "Expired" });
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "expired" }]);
  });

  it("waits out the challenge window without submitting", async () => {
    const store = fakeStore();
    let builds = 0;
    const result = await runFinalizeReady(BATCH_ID, {
      store,
      poolClient: { getBatch: async () => onchainBatch("Proposed", FUTURE) },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      buildFinalizeTx: (async () => {
        builds += 1;
        return "X";
      }) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ finalized: false, reason: "challenge-window-open" });
    expect(builds).toBe(0);
    expect(store.batchStatuses).toStrictEqual([]);
  });

  it("leaves non-proposed batches alone", async () => {
    for (const [status, reason] of [
      ["Active", "not-proposed"],
      ["Disputed", "disputed"],
    ] as const) {
      const store = fakeStore();
      const result = await runFinalizeReady(BATCH_ID, {
        store,
        poolClient: { getBatch: async () => onchainBatch(status, PAST) },
        txServer: null as never,
        submitServer: null as never,
        stellarConfig: stellarConfig(),
        keeperAddress: KEEPER,
        keeperKeypair: Keypair.fromSecret(TEST_SECRET),
        now: () => NOW,
      });
      expect(result).toMatchObject({ finalized: false, reason });
      expect(store.batchStatuses).toStrictEqual([]);
    }
  });

  it("heals the mirror when the batch is already final", async () => {
    const store = fakeStore();
    const result = await runFinalizeReady(BATCH_ID, {
      store,
      poolClient: { getBatch: async () => onchainBatch("Triggered", PAST) },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      now: () => NOW,
    });
    expect(result).toMatchObject({ finalized: false, reason: "already-final" });
    expect(store.proposalStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "finalized" }]);
    expect(store.batchStatuses).toStrictEqual([{ batchId: BATCH_ID, status: "triggered" }]);
  });

  it("returns success with an unknown outcome when the re-read fails", async () => {
    const store = fakeStore();
    let reads = 0;
    const result = await runFinalizeReady(BATCH_ID, {
      store,
      poolClient: {
        getBatch: async () => {
          reads += 1;
          if (reads === 1) {
            return onchainBatch("Proposed", PAST);
          }
          throw new Error("rpc down");
        },
      },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      buildFinalizeTx: (async () => "UNSIGNED-XDR") as never,
      submitTx: (async () => ({ hash: "e".repeat(64), ledger: 11 })) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ finalized: true, txHash: "e".repeat(64), status: null });
    expect(store.batchStatuses).toStrictEqual([]);
  });

  it("rejects batches that are not ready", async () => {
    const base = {
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      now: () => NOW,
    };
    const missingBatch = fakeStore();
    missingBatch.loadBatchForWeather = async () => null;
    await expect(
      runFinalizeReady(BATCH_ID, {
        ...base,
        store: missingBatch,
        poolClient: { getBatch: async () => onchainBatch("Proposed", PAST) },
      }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_FOUND" });

    await expect(
      runFinalizeReady(BATCH_ID, {
        ...base,
        store: fakeStore(),
        poolClient: { getBatch: async () => onchainBatch("Proposed", null) },
      }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });

    await expect(
      runFinalizeReady(BATCH_ID, {
        ...base,
        store: fakeStore(),
        poolClient: {
          getBatch: async () => {
            throw new Error("rpc down");
          },
        },
      }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
  });

  it("maps build and submit failures", async () => {
    const base = {
      store: fakeStore(),
      poolClient: { getBatch: async () => onchainBatch("Proposed", PAST) },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      now: () => NOW,
    };
    await expect(
      runFinalizeReady(BATCH_ID, {
        ...base,
        buildFinalizeTx: (async () => {
          throw new Error("sim trap");
        }) as never,
      }),
    ).rejects.toMatchObject({ code: "BUILD_FAILED" });
    await expect(
      runFinalizeReady(BATCH_ID, {
        ...base,
        buildFinalizeTx: (async () => "UNSIGNED-XDR") as never,
        submitTx: (async () => {
          throw new Error("rpc down");
        }) as never,
      }),
    ).rejects.toMatchObject({ code: "SUBMIT_FAILED" });
  });
});
