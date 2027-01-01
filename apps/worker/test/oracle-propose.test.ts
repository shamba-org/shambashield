import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import type {
  OnChainBatch,
  OnChainBatchStatus,
  ProposeObservationTxInput,
  StellarConfig,
} from "@shambashield/stellar";
import type { ChainSubmitInput } from "../src/chain/submit.ts";
import { runOraclePropose } from "../src/jobs/oracle-propose.ts";
import {
  canonicalObservationRecord,
  computeObservationHash,
  hashObservationRecord,
} from "../src/oracle/payload.ts";
import type {
  BatchWeatherInput,
  ObservationRow,
  ProposalRecord,
  ProposalStore,
} from "../src/weather/store.ts";

/** Throwaway test key. Never funded; used only as an identifier. */
const TEST_SECRET = "SAYG3KS57F7UWZYKJZUPISH5MIHL57DTXKYPZCWGXVVMNQLAHLV4N2Q4";
const KEEPER = Keypair.fromSecret(TEST_SECRET).publicKey();
const CONTRACT_ID = "CAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQTCQKRMFYYDENBWHA5DYPSBFLM";
const BATCH_ID = "00000000-0000-0000-0000-000000000001";
const NOW = new Date("2026-04-02T00:00:00Z");
const SIGNERS = ["11".repeat(32), "22".repeat(32), "33".repeat(32)];

function batchFixture(overrides: Partial<BatchWeatherInput> = {}): BatchWeatherInput {
  return {
    id: BATCH_ID,
    onchainBatchId: 7n,
    gridCellId: "cell-001",
    timezone: "Africa/Dar_es_Salaam",
    seasonStart: new Date("2026-03-01T00:00:00+03:00"),
    seasonEnd: new Date("2026-03-03T23:59:59+03:00"),
    evaluationTs: new Date("2026-04-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    status: "active",
    ...overrides,
  };
}

function obsRow(
  role: "primary" | "check",
  total: number,
  observedDays = 3,
): ObservationRow {
  return {
    batchId: BATCH_ID,
    role,
    source: role === "primary" ? "chirps" : "nasa-power",
    gridCellId: "cell-001",
    seasonStart: new Date("2026-03-01T00:00:00Z"),
    seasonEnd: new Date("2026-03-03T00:00:00Z"),
    rainfallMmX100: total,
    expectedDays: 3,
    observedDays,
    rawUri: `${role}/cell-001.json`,
    rawSha256: (role === "primary" ? "1" : "2").repeat(64),
    datasetVersion: "test",
    computedAt: new Date("2026-04-02T00:00:00Z"),
  };
}

interface FakeStore extends ProposalStore {
  proposals: ProposalRecord[];
  statuses: Map<string, string>;
}

function fakeStore(batch: BatchWeatherInput | null, observations: ObservationRow[]): FakeStore {
  const proposals: ProposalRecord[] = [];
  const statuses = new Map<string, string>();
  return {
    proposals,
    statuses,
    loadBatchForWeather: async () => batch,
    loadObservations: async () => [...observations],
    saveObservations: async () => {},
    loadProposal: async () => proposals[0] ?? null,
    saveProposal: async (row) => {
      const id = `proposal-${proposals.length + 1}`;
      proposals.push({ id, txHash: null, status: "proposed", ...row });
      return id;
    },
    setProposalSubmitted: async (id, txHash) => {
      const found = proposals.find((row) => row.id === id);
      if (found) {
        found.txHash = txHash;
      }
    },
    setProposalStatus: async () => {},
    setBatchStatus: async (id, status) => {
      statuses.set(id, status);
    },
  };
}

function onchainBatch(status: OnChainBatchStatus): OnChainBatch {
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
    proposedRainfallMmX100: null,
    proposedDataHash: null,
    proposedAt: null,
    challengeDeadline: null,
    resolvedAt: null,
    paidAmount: 0n,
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

function signerEndpoints() {
  return SIGNERS.map((signer, index) => ({ url: `https://signer-${index}.test/sign`, signer }));
}

function signerFetch() {
  return (async (url: unknown) => {
    const index = Number(String(url).match(/signer-(\d)/)?.[1] ?? 0);
    return {
      ok: true,
      status: 200,
      json: async () => ({ signer: SIGNERS[index], signature: "aa".repeat(64) }),
    };
  }) as unknown as typeof fetch;
}

describe("runOraclePropose", () => {
  it("proposes with stored observations and two signatures", async () => {
    const store = fakeStore(batchFixture(), [obsRow("primary", 300), obsRow("check", 300)]);
    let builtInput: ProposeObservationTxInput | null = null;
    let submitted: ChainSubmitInput | null = null;
    const result = await runOraclePropose(BATCH_ID, {
      store,
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet",
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      signerFetch: signerFetch(),
      buildProposalTx: (async (input: ProposeObservationTxInput) => {
        builtInput = input;
        return "UNSIGNED-XDR";
      }) as never,
      submitTx: (async (input: ChainSubmitInput, deps: { recordHash: (hash: string) => Promise<void> }) => {
        submitted = input;
        await deps.recordHash("b".repeat(64));
        return { hash: "b".repeat(64), ledger: 9 };
      }) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ proposed: true, duplicate: false, txHash: "b".repeat(64) });
    expect(builtInput).toMatchObject({
      batchId: 7n,
      rainfallMmX100: 300,
      sourcePublicKey: KEEPER,
      signatures: [
        { signer: SIGNERS[0], signature: "aa".repeat(64) },
        { signer: SIGNERS[1], signature: "aa".repeat(64) },
      ],
    });
    expect(submitted).toMatchObject({ kind: "oracle-propose", unsignedXdr: "UNSIGNED-XDR" });
    expect(store.proposals).toHaveLength(1);
    expect(store.proposals[0]).toMatchObject({
      rainfallMmX100: 300,
      txHash: "b".repeat(64),
      signatures: [`${SIGNERS[0]}:${"aa".repeat(64)}`, `${SIGNERS[1]}:${"aa".repeat(64)}`],
    });
    expect(store.statuses.get(BATCH_ID)).toBe("trigger_proposed");
    const expectedHash = await computeObservationHash({
      contractId: CONTRACT_ID,
      batchId: 7n,
      rainfallMmX100: 300,
      dataHash: store.proposals[0]!.dataHash,
      observedAt: BigInt(Math.floor(NOW.getTime() / 1000)),
    });
    expect(result.payloadHash).toBe(expectedHash);
  });

  it("returns duplicates without resubmitting", async () => {
    const store = fakeStore(batchFixture(), []);
    store.proposals.push({
      id: "proposal-1",
      batchId: BATCH_ID,
      rainfallMmX100: 300,
      dataHash: "cd".repeat(32),
      observedAt: new Date("2026-05-01T00:00:00Z"),
      signatures: [`${SIGNERS[0]}:${"aa".repeat(64)}`],
      txHash: "c".repeat(64),
      status: "proposed",
    });
    let builds = 0;
    const result = await runOraclePropose(BATCH_ID, {
      store,
      poolClient: {
        getBatch: async () => {
          throw new Error("must not check chain on duplicates");
        },
      },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet",
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      buildProposalTx: (async () => {
        builds += 1;
        return "X";
      }) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ proposed: true, duplicate: true, txHash: "c".repeat(64) });
    expect(builds).toBe(0);
  });

  it("resumes a proposal row without re-signing", async () => {
    const store = fakeStore(batchFixture(), [obsRow("primary", 300), obsRow("check", 300)]);
    store.proposals.push({
      id: "proposal-1",
      batchId: BATCH_ID,
      rainfallMmX100: 300,
      dataHash: "cd".repeat(32),
      observedAt: new Date("2026-05-01T00:00:00Z"),
      signatures: [`${SIGNERS[0]}:${"bb".repeat(64)}`, `${SIGNERS[2]}:${"bb".repeat(64)}`],
      txHash: null,
      status: "proposed",
    });
    let builtInput: ProposeObservationTxInput | null = null;
    let fetches = 0;
    const result = await runOraclePropose(BATCH_ID, {
      store,
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet",
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      signerFetch: (async () => {
        fetches += 1;
        throw new Error("must not re-sign on resume");
      }) as unknown as typeof fetch,
      buildProposalTx: (async (input: ProposeObservationTxInput) => {
        builtInput = input;
        return "UNSIGNED-XDR";
      }) as never,
      submitTx: (async (input: ChainSubmitInput, deps: { recordHash: (hash: string) => Promise<void> }) => {
        await deps.recordHash("d".repeat(64));
        return { hash: "d".repeat(64), ledger: 9 };
      }) as never,
      now: () => NOW,
    });
    expect(result).toMatchObject({ proposed: true, duplicate: false, txHash: "d".repeat(64) });
    expect(fetches).toBe(0);
    expect(builtInput).toMatchObject({
      dataHash: "cd".repeat(32),
      signatures: [
        { signer: SIGNERS[0], signature: "bb".repeat(64) },
        { signer: SIGNERS[2], signature: "bb".repeat(64) },
      ],
    });
    expect(store.proposals).toHaveLength(1);
  });

  it("sends disagreement and gaps to manual review", async () => {
    const disagreeing = fakeStore(batchFixture(), [obsRow("primary", 300), obsRow("check", 50_000)]);
    const disagree = await runOraclePropose(BATCH_ID, {
      store: disagreeing,
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet",
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      now: () => NOW,
    });
    expect(disagree).toMatchObject({ proposed: false, reason: "manual-review" });
    expect(disagreeing.proposals).toHaveLength(0);

    const gappy = fakeStore(batchFixture(), [obsRow("primary", 300, 2), obsRow("check", 300)]);
    const gap = await runOraclePropose(BATCH_ID, {
      store: gappy,
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet",
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      now: () => NOW,
    });
    expect(gap).toMatchObject({ proposed: false, reason: "manual-review" });
  });

  it("rejects batches that are not ready", async () => {
    const base = {
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet" as const,
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      now: () => NOW,
    };
    const obs = [obsRow("primary", 300), obsRow("check", 300)];
    await expect(runOraclePropose(BATCH_ID, { ...base, store: fakeStore(null, obs) }))
      .rejects.toMatchObject({ code: "BATCH_NOT_FOUND" });
    await expect(
      runOraclePropose(BATCH_ID, { ...base, store: fakeStore(batchFixture({ status: "draft" }), obs) }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
    await expect(
      runOraclePropose(
        BATCH_ID,
        { ...base, store: fakeStore(batchFixture({ onchainBatchId: null }), obs) },
      ),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
    await expect(
      runOraclePropose(BATCH_ID, {
        ...base,
        store: fakeStore(batchFixture(), obs),
        now: () => new Date("2026-01-01T00:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
    await expect(
      runOraclePropose(BATCH_ID, {
        ...base,
        store: fakeStore(batchFixture(), obs),
        now: () => new Date("2026-09-01T00:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "PROPOSAL_WINDOW_CLOSED" });
    await expect(
      runOraclePropose(BATCH_ID, {
        ...base,
        store: fakeStore(batchFixture(), []),
        stellarConfig: { ...stellarConfig(), coverPoolContractId: null },
      }),
    ).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    await expect(
      runOraclePropose(BATCH_ID, { ...base, store: fakeStore(batchFixture(), []) }),
    ).rejects.toMatchObject({ code: "NEEDS_EVALUATION" });
  });

  it("refuses when the on-chain batch is not Active", async () => {
    const store = fakeStore(batchFixture(), [obsRow("primary", 300), obsRow("check", 300)]);
    let fetches = 0;
    const deps = {
      store,
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet" as const,
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      signerFetch: (async () => {
        fetches += 1;
        throw new Error("must not sign when chain is not ready");
      }) as unknown as typeof fetch,
      now: () => NOW,
    };
    await expect(
      runOraclePropose(BATCH_ID, { ...deps, poolClient: { getBatch: async () => onchainBatch("Expired") } }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
    await expect(
      runOraclePropose(BATCH_ID, { ...deps, poolClient: { getBatch: async () => null } }),
    ).rejects.toMatchObject({ code: "BATCH_NOT_READY" });
    expect(fetches).toBe(0);
  });

  it("maps signer, build, and submit failures", async () => {
    const store = fakeStore(batchFixture(), [obsRow("primary", 300), obsRow("check", 300)]);
    const base = {
      store,
      poolClient: { getBatch: async () => onchainBatch("Active") },
      txServer: null as never,
      submitServer: null as never,
      stellarConfig: stellarConfig(),
      network: "testnet" as const,
      keeperAddress: KEEPER,
      keeperKeypair: Keypair.fromSecret(TEST_SECRET),
      signerEndpoints: signerEndpoints(),
      now: () => NOW,
    };
    const failingFetch = (async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    await expect(runOraclePropose(BATCH_ID, { ...base, signerFetch: failingFetch }))
      .rejects.toMatchObject({ code: "SIGNERS_UNAVAILABLE" });
    expect(store.proposals).toHaveLength(0);

    await expect(
      runOraclePropose(BATCH_ID, {
        ...base,
        signerFetch: signerFetch(),
        buildProposalTx: (async () => {
          throw new Error("sim trap");
        }) as never,
      }),
    ).rejects.toMatchObject({ code: "BUILD_FAILED" });

    await expect(
      runOraclePropose(BATCH_ID, {
        ...base,
        signerFetch: signerFetch(),
        buildProposalTx: (async () => "UNSIGNED-XDR") as never,
        submitTx: (async () => {
          throw new Error("rpc down");
        }) as never,
      }),
    ).rejects.toMatchObject({ code: "SUBMIT_FAILED" });
    expect(store.proposals).toHaveLength(1);
    expect(store.proposals[0]!.txHash).toBeNull();
  });

  it("builds the canonical data hash deterministically", () => {
    const canonical = canonicalObservationRecord({
      contractId: CONTRACT_ID,
      batchId: 7n,
      rainfallMmX100: 300,
      observedAt: 1_776_000_000n,
      primary: {
        source: "chirps",
        datasetVersion: "CHIRPS-2.0",
        rawUri: "chirps/cell-001/season.json",
        rawSha256: "1".repeat(64),
        expectedDays: 3,
        observedDays: 3,
        totalMmX100: 300,
      },
      check: {
        source: "nasa-power",
        datasetVersion: "POWER-DAILY",
        rawUri: "nasa-power/cell-001/season.json",
        rawSha256: "2".repeat(64),
        expectedDays: 3,
        observedDays: 3,
        totalMmX100: 300,
      },
    });
    expect(canonical).toBe(
      '{"format":"shambashield-observation/1","contractId":"CAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQTCQKRMFYYDENBWHA5DYPSBFLM","batchId":"7","rainfallMmX100":300,"observedAt":"1776000000",' +
        '"primary":{"source":"chirps","datasetVersion":"CHIRPS-2.0","rawUri":"chirps/cell-001/season.json","rawSha256":"1111111111111111111111111111111111111111111111111111111111111111","expectedDays":3,"observedDays":3,"totalMmX100":300},' +
        '"check":{"source":"nasa-power","datasetVersion":"POWER-DAILY","rawUri":"nasa-power/cell-001/season.json","rawSha256":"2222222222222222222222222222222222222222222222222222222222222222","expectedDays":3,"observedDays":3,"totalMmX100":300}}',
    );
    expect(hashObservationRecord(canonical)).toMatch(/^[0-9a-f]{64}$/);
  });
});
