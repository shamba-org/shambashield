import { describe, expect, it } from "vitest";
import type { xdr } from "@stellar/stellar-sdk";
import {
  batchKey,
  claimedKey,
  configKey,
  nextBatchIdKey,
  reservedLiabilityKey,
  sacBalanceKey,
} from "../src/bindings/cover-pool.ts";
import type { StellarConfig } from "../src/config.ts";
import {
  ContractReadError,
  CoverPoolClient,
  type LedgerReader,
} from "../src/contract-client.ts";
import {
  batchMap,
  configMap,
  dataEntry,
  dataLedgerKey,
  fixedContract,
  instanceWith,
  LEAF_HASH,
  sacBalanceMap,
  scvI128,
  scvU64,
} from "./xdr-fixtures.ts";

const POOL = fixedContract(7);
const USDC = fixedContract(8);

function testConfig(overrides: Partial<StellarConfig> = {}): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://example.invalid",
    networkPassphrase: "Test SDF Network ; September 2015",
    coverPoolContractId: POOL.strkey,
    usdcSacAddress: USDC.strkey,
    ...overrides,
  };
}

function notFound(): { code: number } {
  return { code: 404 };
}

function fakeReader(handlers: {
  instance?: xdr.ScContractInstance | { code: number };
  entries?: Map<string, xdr.ScVal>;
  failReadsWith?: unknown;
}): LedgerReader {
  return {
    getContractInstance: async () => {
      if (handlers.failReadsWith !== undefined) {
        throw handlers.failReadsWith;
      }
      const instance = handlers.instance;
      if (!instance || "code" in instance) {
        throw notFound();
      }
      return instance;
    },
    getContractData: async (_contract, key) => {
      if (handlers.failReadsWith !== undefined) {
        throw handlers.failReadsWith;
      }
      const val = handlers.entries?.get(key.toXDR("base64"));
      if (!val) {
        throw notFound();
      }
      return { key: dataLedgerKey(key), val: dataEntry(key, val) };
    },
  };
}

function poolInstance(reserved: bigint, nextId: bigint): xdr.ScContractInstance {
  return instanceWith([
    [configKey(), configMap()],
    [reservedLiabilityKey(), scvI128(reserved)],
    [nextBatchIdKey(), scvU64(nextId)],
  ]);
}

function expectReadError(promise: Promise<unknown>, code: string): Promise<void> {
  return promise.then(
    () => {
      throw new Error("expected ContractReadError");
    },
    (error: unknown) => {
      expect(error).toBeInstanceOf(ContractReadError);
      expect((error as ContractReadError).code).toBe(code);
    },
  );
}

describe("CoverPoolClient.getPoolState", () => {
  it("reads config, reserved liability, and pool balance", async () => {
    const reader = fakeReader({
      instance: poolInstance(2_500_0000000n, 4n),
      entries: new Map([
        [sacBalanceKey(POOL.strkey).toXDR("base64"), sacBalanceMap(10_000_0000000n, true)],
      ]),
    });
    const state = await new CoverPoolClient(testConfig(), reader).getPoolState();
    expect(state.reservedLiability).toBe(2_500_0000000n);
    expect(state.nextBatchId).toBe(4n);
    expect(state.poolBalance).toBe(10_000_0000000n);
    expect(state.usdcFrozen).toBe(false);
    expect(state.freeCapital).toBe(7_500_0000000n);
    expect(state.config.oracleThreshold).toBe(2);
  });

  it("treats a missing balance entry as an unfunded pool", async () => {
    const reader = fakeReader({ instance: poolInstance(0n, 1n), entries: new Map() });
    const state = await new CoverPoolClient(testConfig(), reader).getPoolState();
    expect(state.poolBalance).toBe(0n);
    expect(state.usdcFrozen).toBe(false);
    expect(state.freeCapital).toBe(0n);
  });

  it("reports a frozen USDC balance", async () => {
    const reader = fakeReader({
      instance: poolInstance(0n, 1n),
      entries: new Map([
        [sacBalanceKey(POOL.strkey).toXDR("base64"), sacBalanceMap(5n, false)],
      ]),
    });
    const state = await new CoverPoolClient(testConfig(), reader).getPoolState();
    expect(state.usdcFrozen).toBe(true);
  });

  it("fails closed when reserved liability exceeds the balance", async () => {
    const reader = fakeReader({
      instance: poolInstance(10n, 1n),
      entries: new Map([
        [sacBalanceKey(POOL.strkey).toXDR("base64"), sacBalanceMap(9n, true)],
      ]),
    });
    await expectReadError(
      new CoverPoolClient(testConfig(), reader).getPoolState(),
      "ACCOUNTING_MISMATCH",
    );
  });

  it("maps missing contracts and malformed storage", async () => {
    const missing = fakeReader({ instance: notFound() });
    await expectReadError(
      new CoverPoolClient(testConfig(), missing).getPoolState(),
      "CONTRACT_NOT_FOUND",
    );

    const noConfig = fakeReader({
      instance: instanceWith([[reservedLiabilityKey(), scvI128(0n)]]),
    });
    await expectReadError(
      new CoverPoolClient(testConfig(), noConfig).getPoolState(),
      "MALFORMED_STATE",
    );

    const broken = fakeReader({ failReadsWith: new Error("boom") });
    await expectReadError(
      new CoverPoolClient(testConfig(), broken).getPoolState(),
      "RPC_ERROR",
    );
  });

  it("requires contract and USDC configuration", async () => {
    const reader = fakeReader({ instance: poolInstance(0n, 1n) });
    await expectReadError(
      new CoverPoolClient(testConfig({ coverPoolContractId: null }), reader).getPoolState(),
      "CONTRACT_NOT_CONFIGURED",
    );
    await expectReadError(
      new CoverPoolClient(testConfig({ usdcSacAddress: null }), reader).getPoolState(),
      "USDC_NOT_CONFIGURED",
    );
  });
});

describe("CoverPoolClient.getBatch", () => {
  it("reads a batch and returns null when missing", async () => {
    const key = batchKey(7n);
    const reader = fakeReader({
      entries: new Map([[key.toXDR("base64"), batchMap()]]),
    });
    const client = new CoverPoolClient(testConfig(), reader);
    const batch = await client.getBatch(7n);
    expect(batch?.status).toBe("Proposed");
    expect(batch?.liability).toBe(2_500_0000000n);
    await expect(client.getBatch(8n)).resolves.toBeNull();
  });
});

describe("CoverPoolClient.isClaimed", () => {
  it("checks the claim marker", async () => {
    const key = claimedKey(LEAF_HASH);
    const reader = fakeReader({
      entries: new Map([[key.toXDR("base64"), scvU64(0n)]]),
    });
    const client = new CoverPoolClient(testConfig(), reader);
    await expect(client.isClaimed(LEAF_HASH)).resolves.toBe(true);
    await expect(client.isClaimed("88".repeat(32))).resolves.toBe(false);
    await expect(client.isClaimed("not-hex")).rejects.toThrow(RangeError);
  });
});
