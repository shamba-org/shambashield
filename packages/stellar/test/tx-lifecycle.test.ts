import { describe, expect, it } from "vitest";
import { Networks } from "@stellar/stellar-sdk";
import type { StellarConfig } from "../src/config.ts";
import { readAddress, readBytes, readBytes32, readI128, readMap, readU32, readU64, readVec } from "../src/scval.ts";
import { buildChallengeTx } from "../src/tx/challenge.ts";
import { buildCreateBatchTx } from "../src/tx/create-batch.ts";
import { buildProposeObservationTx } from "../src/tx/propose-observation.ts";
import { TxBuildError } from "../src/tx/build.ts";
import {
  DATA_HASH,
  decodeInvoke,
  fakeTxServer,
  fixedContract,
  GRID_REF,
  MERKLE_ROOT,
  ORG_REF,
  randomAccount,
  SIGNER_1,
  SIGNER_2,
} from "./xdr-fixtures.ts";

const POOL = fixedContract(7);
const PASSPHRASE = Networks.TESTNET;

function testConfig(): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://example.invalid",
    networkPassphrase: PASSPHRASE,
    coverPoolContractId: POOL.strkey,
    usdcSacAddress: fixedContract(8).strkey,
  };
}

describe("buildCreateBatchTx", () => {
  it("encodes create_batch args in contract order", async () => {
    const challenger = randomAccount();
    const envelope = await buildCreateBatchTx(
      {
        orgRef: ORG_REF,
        gridRef: GRID_REF,
        challenger: challenger.strkey,
        batchUuid: "0a".repeat(32),
        seasonStartTs: 1_700_000_000n,
        seasonEndTs: 1_750_000_000n,
        evaluationTs: 1_760_000_000n,
        thresholdMmX100: 25_000,
        payoutAmountStroops: 25_0000000n,
        enrollmentCount: 100,
        merkleRoot: MERKLE_ROOT,
        premiumStroops: 0n,
        sourcePublicKey: challenger.strkey,
      },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.source).toBe(challenger.strkey);
    expect(decoded.contractId).toBe(POOL.strkey);
    expect(decoded.functionName).toBe("create_batch");
    expect(decoded.args).toHaveLength(12);
    const [orgRef, gridRef, who, uuid, start, end, evalTs, threshold, payout, count, root, premium] =
      decoded.args;
    expect(readBytes32(orgRef!, "orgRef")).toBe(ORG_REF);
    expect(readBytes32(gridRef!, "gridRef")).toBe(GRID_REF);
    expect(readAddress(who!, "challenger")).toBe(challenger.strkey);
    expect(readBytes32(uuid!, "uuid")).toBe("0a".repeat(32));
    expect(readU64(start!, "start")).toBe(1_700_000_000n);
    expect(readU64(end!, "end")).toBe(1_750_000_000n);
    expect(readU64(evalTs!, "eval")).toBe(1_760_000_000n);
    expect(readU32(threshold!, "threshold")).toBe(25_000);
    expect(readI128(payout!, "payout")).toBe(25_0000000n);
    expect(readU32(count!, "count")).toBe(100);
    expect(readBytes32(root!, "root")).toBe(MERKLE_ROOT);
    expect(readI128(premium!, "premium")).toBe(0n);
  });

  it("rejects bad input without touching RPC", async () => {
    const challenger = randomAccount();
    const valid = {
      orgRef: ORG_REF,
      gridRef: GRID_REF,
      challenger: challenger.strkey,
      batchUuid: "0a".repeat(32),
      seasonStartTs: 1n,
      seasonEndTs: 2n,
      evaluationTs: 3n,
      thresholdMmX100: 1,
      payoutAmountStroops: 1n,
      enrollmentCount: 1,
      merkleRoot: MERKLE_ROOT,
      premiumStroops: 0n,
      sourcePublicKey: challenger.strkey,
    };
    await expect(buildCreateBatchTx({ ...valid, orgRef: "zz" }, testConfig())).rejects.toThrow(
      RangeError,
    );
    await expect(
      buildCreateBatchTx({ ...valid, thresholdMmX100: 2 ** 32 }, testConfig()),
    ).rejects.toThrow(RangeError);
  });
});

describe("buildProposeObservationTx", () => {
  it("encodes signatures as a vec of maps", async () => {
    const keeper = randomAccount();
    const sig1 = "01".repeat(64);
    const sig2 = "02".repeat(64);
    const envelope = await buildProposeObservationTx(
      {
        batchId: 7n,
        rainfallMmX100: 12_345,
        dataHash: DATA_HASH,
        observedAt: 1_760_000_050n,
        signatures: [
          { signer: SIGNER_1, signature: sig1 },
          { signer: SIGNER_2, signature: sig2 },
        ],
        sourcePublicKey: keeper.strkey,
      },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.functionName).toBe("propose_observation");
    expect(decoded.args).toHaveLength(5);
    const [batchId, rainfall, dataHash, observedAt, signatures] = decoded.args;
    expect(readU64(batchId!, "batchId")).toBe(7n);
    expect(readU32(rainfall!, "rainfall")).toBe(12_345);
    expect(readBytes32(dataHash!, "dataHash")).toBe(DATA_HASH);
    expect(readU64(observedAt!, "observedAt")).toBe(1_760_000_050n);
    const sigVec = readVec(signatures!, "signatures");
    expect(sigVec).toHaveLength(2);
    const first = readMap(sigVec[0]!, "signatures[0]");
    const firstSigner = first.get("signer");
    expect(firstSigner && readBytes32(firstSigner, "signer")).toBe(SIGNER_1);
    const second = readMap(sigVec[1]!, "signatures[1]");
    const secondSig = second.get("signature");
    expect(secondSig && readBytes(secondSig, "signature")).toBe(sig2);
  });

  it("emits signature maps with sorted keys", async () => {
    const keeper = randomAccount();
    const envelope = await buildProposeObservationTx(
      {
        batchId: 7n,
        rainfallMmX100: 12_345,
        dataHash: DATA_HASH,
        observedAt: 1_760_000_050n,
        signatures: [{ signer: SIGNER_1, signature: "01".repeat(64) }],
        sourcePublicKey: keeper.strkey,
      },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    const sigVec = readVec(decoded.args[4]!, "signatures");
    const keys = [...readMap(sigVec[0]!, "signatures[0]").keys()];
    expect(keys).toStrictEqual(["signature", "signer"]);
  });

  it("rejects empty and malformed signatures", async () => {
    const keeper = randomAccount();
    const base = {
      batchId: 1n,
      rainfallMmX100: 1,
      dataHash: DATA_HASH,
      observedAt: 1n,
      sourcePublicKey: keeper.strkey,
    };
    await expect(
      buildProposeObservationTx({ ...base, signatures: [] }, testConfig()),
    ).rejects.toThrow(RangeError);
    await expect(
      buildProposeObservationTx(
        { ...base, signatures: [{ signer: SIGNER_1, signature: "zz" }] },
        testConfig(),
      ),
    ).rejects.toThrow(RangeError);
  });
});

describe("buildChallengeTx", () => {
  it("encodes challenge_observation args", async () => {
    const challenger = randomAccount();
    const reasonHash = "55".repeat(32);
    const envelope = await buildChallengeTx(
      {
        batchId: 7n,
        challenger: challenger.strkey,
        reasonHash,
        sourcePublicKey: challenger.strkey,
      },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.functionName).toBe("challenge_observation");
    expect(decoded.args).toHaveLength(3);
    const [batchId, who, reason] = decoded.args;
    expect(readU64(batchId!, "batchId")).toBe(7n);
    expect(readAddress(who!, "challenger")).toBe(challenger.strkey);
    expect(readBytes32(reason!, "reason")).toBe(reasonHash);
  });
});

describe("unsigned tx failures", () => {
  it("maps configuration and simulation failures", async () => {
    const challenger = randomAccount();
    const input = {
      batchId: 1n,
      challenger: challenger.strkey,
      reasonHash: "55".repeat(32),
      sourcePublicKey: challenger.strkey,
    };
    await expect(
      buildChallengeTx(input, testConfig(), {
        ...fakeTxServer(),
        getAccount: async () => {
          throw new Error("no connection");
        },
      }),
    ).rejects.toMatchObject({ name: "TxBuildError", code: "RPC_ERROR" });
    await expect(
      buildChallengeTx(input, testConfig(), {
        ...fakeTxServer(),
        prepareTransaction: async () => {
          throw new Error("simulation trap");
        },
      }),
    ).rejects.toMatchObject({ name: "TxBuildError", code: "SIMULATION_FAILED" });
    const badConfig = testConfig();
    badConfig.coverPoolContractId = null;
    await expect(buildChallengeTx(input, badConfig, fakeTxServer())).rejects.toMatchObject({
      name: "TxBuildError",
      code: "NOT_CONFIGURED",
    });
    expect(new TxBuildError("INVALID_INPUT", "x").code).toBe("INVALID_INPUT");
  });
});
