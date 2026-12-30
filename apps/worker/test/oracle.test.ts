import { describe, expect, it } from "vitest";
import { computeObservationHash } from "../src/oracle/payload.ts";
import { decideProposal } from "../src/oracle/policy.ts";

/**
 * Fixed vector mirrored from the contract test
 * observation_payload_matches_fixed_vector (contract bytes 1..=32,
 * batch 7, rainfall 12345, data hash ab*32, observed_at 1760000050).
 */
const VECTOR_CONTRACT_ID = "CAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQTCQKRMFYYDENBWHA5DYPSBFLM";
const VECTOR_HASH = "ddfd02973d86d9569d426ce278c39ebe66b0b29b8df65f1a6651b9ecaf2f10c2";

describe("computeObservationHash", () => {
  it("matches the Rust observation payload vector", async () => {
    await expect(
      computeObservationHash({
        contractId: VECTOR_CONTRACT_ID,
        batchId: 7n,
        rainfallMmX100: 12345,
        dataHash: "ab".repeat(32),
        observedAt: 1760000050n,
      }),
    ).resolves.toBe(VECTOR_HASH);
  });

  it("rejects malformed inputs", async () => {
    const valid = {
      contractId: VECTOR_CONTRACT_ID,
      batchId: 7n,
      rainfallMmX100: 12345,
      dataHash: "ab".repeat(32),
      observedAt: 1760000050n,
    };
    await expect(
      computeObservationHash({
        ...valid,
        contractId: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      }),
    ).rejects.toThrow(RangeError);
    await expect(computeObservationHash({ ...valid, dataHash: "zz" })).rejects.toThrow(
      RangeError,
    );
    await expect(computeObservationHash({ ...valid, batchId: -1n })).rejects.toThrow(RangeError);
    await expect(
      computeObservationHash({ ...valid, rainfallMmX100: 2 ** 32 }),
    ).rejects.toThrow(RangeError);
    await expect(computeObservationHash({ ...valid, observedAt: 1n << 64n })).rejects.toThrow(
      RangeError,
    );
  });
});

describe("decideProposal", () => {
  it.each([
    [100, 150, 10_000, "propose-trigger"],
    [20_000, 21_000, 10_000, "propose-no-trigger"],
    [8_000, 8_000, 10_000, "propose-trigger"],
    [12_000, 12_000, 10_000, "propose-no-trigger"],
    [9_000, 9_000, 10_000, "propose-trigger"],
    [9_000, 11_000, 10_000, "manual-review"],
    [9_500, 9_600, 10_000, "manual-review"],
    [10_500, 10_600, 10_000, "manual-review"],
    [10_000, 10_000, 10_000, "manual-review"],
  ] as const)("decides %s/%s vs %s as %s", (primary, check, threshold, expected) => {
    expect(decideProposal(primary, check, threshold)).toBe(expected);
  });

  it("rejects invalid thresholds", () => {
    expect(() => decideProposal(1, 1, 0)).toThrow(RangeError);
    expect(() => decideProposal(-1, 1, 10)).toThrow(RangeError);
  });
});
