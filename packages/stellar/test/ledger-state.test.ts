import { describe, expect, it } from "vitest";
import { xdr } from "@stellar/stellar-sdk";
import {
  batchKey,
  claimedKey,
  configKey,
  cooperativeKey,
  decodeBatch,
  decodeBatchStatus,
  decodeConfig,
  decodeNextBatchId,
  decodeReservedLiability,
  decodeSacBalance,
  entryDataValue,
  findInstanceEntry,
  nextBatchIdKey,
  reservedLiabilityKey,
  sacBalanceKey,
} from "../src/bindings/cover-pool.ts";
import { readSymbol, readU64, ScValDecodeError } from "../src/scval.ts";
import {
  dataEntry,
  fixedContract,
  instanceWith,
  randomAccount,
  scvBool,
  scvBytes32,
  scvI128,
  scvMap,
  scvOption,
  scvStatus,
  scvSymbol,
  scvU32,
  scvU64,
  scvVec,
} from "./xdr-fixtures.ts";

const ORG_REF = "11".repeat(32);
const GRID_REF = "22".repeat(32);
const MERKLE_ROOT = "33".repeat(32);
const DATA_HASH = "44".repeat(32);
const LEAF_HASH = "77".repeat(32);
const SIGNER_1 = "aa".repeat(32);
const SIGNER_2 = "bb".repeat(32);
const SIGNER_3 = "cc".repeat(32);

function vecParts(key: xdr.ScVal): xdr.ScVal[] {
  if (!(key instanceof xdr.ScValVec) || !Array.isArray(key.value)) {
    throw new Error("expected a vec key");
  }
  return key.value;
}

describe("ledger keys", () => {
  it("builds instance keys as single-symbol vecs", () => {
    for (const [key, name] of [
      [configKey(), "Config"],
      [reservedLiabilityKey(), "ReservedLiability"],
      [nextBatchIdKey(), "NextBatchId"],
    ] as const) {
      const parts = vecParts(key);
      expect(parts).toHaveLength(1);
      expect(readSymbol(parts[0]!, "variant")).toBe(name);
    }
  });

  it("builds batch and claimed keys", () => {
    const batch = vecParts(batchKey(7n));
    expect(batch).toHaveLength(2);
    expect(readSymbol(batch[0]!, "variant")).toBe("Batch");
    expect(readU64(batch[1]!, "batchId")).toBe(7n);

    const claimed = vecParts(claimedKey(LEAF_HASH));
    expect(claimed).toHaveLength(2);
    expect(readSymbol(claimed[0]!, "variant")).toBe("Claimed");
  });

  it("roundtrips addresses through cooperative and SAC balance keys", () => {
    const { strkey } = randomAccount();
    const coop = vecParts(cooperativeKey(strkey));
    expect(readSymbol(coop[0]!, "variant")).toBe("Cooperative");

    const { strkey: contractId } = fixedContract(9);
    const balance = vecParts(sacBalanceKey(contractId));
    expect(readSymbol(balance[0]!, "variant")).toBe("Balance");
  });

  it("rejects bad key inputs", () => {
    expect(() => batchKey(-1n)).toThrow(RangeError);
    expect(() => batchKey(1n << 64n)).toThrow(RangeError);
    expect(() => claimedKey("not-hex")).toThrow(RangeError);
    expect(() => cooperativeKey("not-an-address")).toThrow(RangeError);
    expect(() => sacBalanceKey("")).toThrow(RangeError);
  });
});

function configMap(): xdr.ScVal {
  const admin = randomAccount();
  const capital = randomAccount();
  const guardian = randomAccount();
  const challenger = randomAccount();
  const usdc = fixedContract(5);
  return scvMap({
    admin: admin.scVal,
    capital_provider: capital.scVal,
    pause_guardian: guardian.scVal,
    risk_challenger: challenger.scVal,
    usdc: usdc.scVal,
    oracle_signers: scvVec([scvBytes32(SIGNER_1), scvBytes32(SIGNER_2), scvBytes32(SIGNER_3)]),
    oracle_threshold: scvU32(2),
    challenge_window_secs: scvU64(172_800n),
    manual_grace_secs: scvU64(604_800n),
    enrollment_paused: scvBool(false),
    open_proposals: scvU32(0),
  });
}

describe("decodeConfig", () => {
  it("decodes a full config", () => {
    const decoded = decodeConfig(configMap());
    expect(decoded.oracleSigners).toStrictEqual([SIGNER_1, SIGNER_2, SIGNER_3]);
    expect(decoded.oracleThreshold).toBe(2);
    expect(decoded.challengeWindowSecs).toBe(172_800n);
    expect(decoded.manualGraceSecs).toBe(604_800n);
    expect(decoded.enrollmentPaused).toBe(false);
    expect(decoded.openProposals).toBe(0);
    expect(decoded.usdc).toMatch(/^C[A-Z2-7]{55}$/);
  });

  it("rejects the wrong signer count", () => {
    const bad = scvMap({
      admin: randomAccount().scVal,
      capital_provider: randomAccount().scVal,
      pause_guardian: randomAccount().scVal,
      risk_challenger: randomAccount().scVal,
      usdc: fixedContract(5).scVal,
      oracle_signers: scvVec([scvBytes32(SIGNER_1), scvBytes32(SIGNER_2)]),
      oracle_threshold: scvU32(2),
      challenge_window_secs: scvU64(172_800n),
      manual_grace_secs: scvU64(604_800n),
      enrollment_paused: scvBool(false),
      open_proposals: scvU32(0),
    });
    expect(() => decodeConfig(bad)).toThrow(ScValDecodeError);
  });
});

function batchMap(): xdr.ScVal {
  return scvMap({
    org_ref: scvBytes32(ORG_REF),
    grid_ref: scvBytes32(GRID_REF),
    challenger: randomAccount().scVal,
    season_start_ts: scvU64(1_700_000_000n),
    season_end_ts: scvU64(1_750_000_000n),
    evaluation_ts: scvU64(1_760_000_000n),
    threshold_mm_x100: scvU32(25_000),
    payout_amount: scvI128(25_0000000n),
    enrollment_count: scvU32(100),
    merkle_root: scvBytes32(MERKLE_ROOT),
    liability: scvI128(2_500_0000000n),
    status: scvStatus("Proposed"),
    proposed_rainfall_mm_x100: scvOption(scvU32(12_345)),
    proposed_data_hash: scvOption(scvBytes32(DATA_HASH)),
    proposed_at: scvOption(scvU64(1_760_000_100n)),
    challenge_deadline: scvOption(scvU64(1_760_172_900n)),
    resolved_at: scvOption(null),
    paid_amount: scvI128(0n),
  });
}

describe("decodeBatch", () => {
  it("decodes a proposed batch with options", () => {
    const decoded = decodeBatch(batchMap());
    expect(decoded).toMatchObject({
      orgRef: ORG_REF,
      gridRef: GRID_REF,
      thresholdMmX100: 25_000,
      payoutAmount: 25_0000000n,
      enrollmentCount: 100,
      merkleRoot: MERKLE_ROOT,
      liability: 2_500_0000000n,
      status: "Proposed",
      proposedRainfallMmX100: 12_345,
      proposedDataHash: DATA_HASH,
      proposedAt: 1_760_000_100n,
      challengeDeadline: 1_760_172_900n,
      resolvedAt: null,
      paidAmount: 0n,
    });
  });

  it("decodes empty options as null", () => {
    const decoded = decodeBatch(
      scvMap({
        org_ref: scvBytes32(ORG_REF),
        grid_ref: scvBytes32(GRID_REF),
        challenger: randomAccount().scVal,
        season_start_ts: scvU64(1n),
        season_end_ts: scvU64(2n),
        evaluation_ts: scvU64(3n),
        threshold_mm_x100: scvU32(1),
        payout_amount: scvI128(1n),
        enrollment_count: scvU32(1),
        merkle_root: scvBytes32(MERKLE_ROOT),
        liability: scvI128(1n),
        status: scvStatus("Active"),
        proposed_rainfall_mm_x100: scvOption(null),
        proposed_data_hash: scvOption(null),
        proposed_at: scvOption(null),
        challenge_deadline: scvOption(null),
        resolved_at: scvOption(null),
        paid_amount: scvI128(0n),
      }),
    );
    expect(decoded.status).toBe("Active");
    expect(decoded.proposedAt).toBeNull();
    expect(decoded.resolvedAt).toBeNull();
  });

  it("rejects an unknown status", () => {
    expect(() => decodeBatchStatus(scvStatus("Pending"))).toThrow(ScValDecodeError);
    for (const name of ["Active", "Proposed", "Disputed", "Triggered", "Expired"]) {
      expect(decodeBatchStatus(scvStatus(name))).toBe(name);
    }
  });
});

describe("scalar and balance decoders", () => {
  it("decodes reserved liability, next batch ID, and SAC balance", () => {
    expect(decodeReservedLiability(scvI128(1_000_0000000n))).toBe(1_000_0000000n);
    expect(decodeNextBatchId(scvU64(4n))).toBe(4n);
    expect(() => decodeReservedLiability(scvU64(1n))).toThrow(ScValDecodeError);

    const balance = decodeSacBalance(
      scvMap({ amount: scvI128(500_0000000n), authorized: scvBool(true), clawback: scvBool(false) }),
    );
    expect(balance).toStrictEqual({ amount: 500_0000000n, authorized: true, clawback: false });
  });
});

describe("entry helpers", () => {
  it("finds instance entries by key", () => {
    const config = configMap();
    const instance = instanceWith([
      [configKey(), config],
      [reservedLiabilityKey(), scvI128(9n)],
    ]);
    expect(findInstanceEntry(instance, configKey())).toBe(config);
    expect(findInstanceEntry(instance, nextBatchIdKey())).toBeNull();
    const empty = new xdr.ScContractInstance({
      executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32).fill(1)),
      storage: null,
    });
    expect(findInstanceEntry(empty, configKey())).toBeNull();
  });

  it("unwraps contract-data entries", () => {
    const val = scvI128(42n);
    expect(entryDataValue(dataEntry(batchKey(1n), val), "test")).toBe(val);
    const ttl = xdr.LedgerEntryData.ttl(
      new xdr.TtlEntry({ keyHash: new Uint8Array(32).fill(3), liveUntilLedgerSeq: 100 }),
    );
    expect(() => entryDataValue(ttl, "test")).toThrow(ScValDecodeError);
  });

  it("builds option vecs", () => {
    expect(scvOption(null)).toBeInstanceOf(xdr.ScValVec);
    expect(scvSymbol("x")).toBeInstanceOf(xdr.ScValSymbol);
  });
});
