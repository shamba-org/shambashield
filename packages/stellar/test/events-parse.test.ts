import { describe, expect, it } from "vitest";
import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  ContractEventError,
  parseContractEvent,
  type RawContractEvent,
} from "../src/events/parse.ts";

const ORG_REF = "11".repeat(32);
const GRID_REF = "22".repeat(32);
const MERKLE_ROOT = "33".repeat(32);
const DATA_HASH = "44".repeat(32);
const REASON_HASH = "55".repeat(32);
const EVIDENCE_HASH = "66".repeat(32);
const LEAF_HASH = "77".repeat(32);

function topics(name: string, version = 1): string[] {
  return [
    nativeToScVal(name, { type: "symbol" }).toXDR("base64"),
    nativeToScVal(version, { type: "u32" }).toXDR("base64"),
  ];
}

function mapValue(entries: Record<string, xdr.ScVal>): string {
  const list = Object.entries(entries).map(
    ([key, val]) =>
      new xdr.ScMapEntry({
        key: nativeToScVal(key, { type: "symbol" }),
        val,
      }),
  );
  return new xdr.ScValMap(list).toXDR("base64");
}

function bytes32(hex: string): xdr.ScVal {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return nativeToScVal(bytes, { type: "bytes" });
}

function u64(value: bigint): xdr.ScVal {
  return nativeToScVal(value, { type: "u64" });
}

function u32(value: number): xdr.ScVal {
  return nativeToScVal(value, { type: "u32" });
}

function i128(value: bigint): xdr.ScVal {
  return nativeToScVal(value, { type: "i128" });
}

function bool(value: boolean): xdr.ScVal {
  return nativeToScVal(value, { type: "bool" });
}

function randomAddress(): { strkey: string; scVal: xdr.ScVal } {
  const strkey = Keypair.random().publicKey();
  return { strkey, scVal: Address.fromString(strkey).toScVal() };
}

function status(name: string): xdr.ScVal {
  return new xdr.ScValVec([nativeToScVal(name, { type: "symbol" })]);
}

function rawEvent(name: string, value: string, version = 1): RawContractEvent {
  return { topics: topics(name, version), value, ledger: 12345, txHash: "a".repeat(64) };
}

function expectEventError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ContractEventError);
    expect((error as ContractEventError).code).toBe(code);
    return;
  }
  expect.unreachable("expected ContractEventError");
}

describe("parseContractEvent", () => {
  it("parses batch_created", () => {
    const parsed = parseContractEvent(
      rawEvent(
        "batch_created",
        mapValue({
          batch_id: u64(7n),
          org_ref: bytes32(ORG_REF),
          grid_ref: bytes32(GRID_REF),
          liability: i128(50_0000000n),
          merkle_root: bytes32(MERKLE_ROOT),
          evaluation_ts: u64(1_800_000_000n),
          threshold_mm_x100: u32(25_000),
        }),
      ),
    );
    expect(parsed).toStrictEqual({
      type: "batch_created",
      ledger: 12345,
      txHash: "a".repeat(64),
      version: 1,
      ledgerClosedAt: null,
      batchId: 7n,
      orgRef: ORG_REF,
      gridRef: GRID_REF,
      liability: 50_0000000n,
      merkleRoot: MERKLE_ROOT,
      evaluationTs: 1_800_000_000n,
      thresholdMmX100: 25_000,
    });
  });

  it("parses capital_deposited and capital_withdrawn", () => {
    const deposited = parseContractEvent(
      rawEvent(
        "capital_deposited",
        mapValue({ amount: i128(1_000_0000000n), free_capital: i128(1_000_0000000n) }),
      ),
    );
    expect(deposited.type).toBe("capital_deposited");
    if (deposited.type === "capital_deposited") {
      expect(deposited.freeCapital).toBe(1_000_0000000n);
    }

    const { strkey, scVal } = randomAddress();
    const withdrawn = parseContractEvent(
      rawEvent(
        "capital_withdrawn",
        mapValue({ amount: i128(100_0000000n), to: scVal, free_capital: i128(900_0000000n) }),
      ),
    );
    expect(withdrawn).toMatchObject({ type: "capital_withdrawn", to: strkey });
  });

  it("parses cooperative_set", () => {
    const { strkey, scVal } = randomAddress();
    const parsed = parseContractEvent(
      rawEvent(
        "cooperative_set",
        mapValue({ address: scVal, org_ref: bytes32(ORG_REF), active: bool(true) }),
      ),
    );
    expect(parsed).toMatchObject({ type: "cooperative_set", address: strkey, active: true });
  });

  it("parses observation_proposed and observation_challenged", () => {
    const proposed = parseContractEvent(
      rawEvent(
        "observation_proposed",
        mapValue({
          batch_id: u64(7n),
          rainfall_mm_x100: u32(12_345),
          data_hash: bytes32(DATA_HASH),
          challenge_deadline: u64(1_800_200_000n),
        }),
      ),
    );
    expect(proposed).toMatchObject({
      type: "observation_proposed",
      rainfallMmX100: 12_345,
      dataHash: DATA_HASH,
    });

    const challenged = parseContractEvent(
      rawEvent(
        "observation_challenged",
        mapValue({ batch_id: u64(7n), reason_hash: bytes32(REASON_HASH) }),
      ),
    );
    expect(challenged).toMatchObject({ type: "observation_challenged", reasonHash: REASON_HASH });
  });

  it("parses batch_finalized and batch_resolved", () => {
    const finalized = parseContractEvent(
      rawEvent("batch_finalized", mapValue({ batch_id: u64(7n), status: status("Triggered") })),
    );
    expect(finalized).toMatchObject({ type: "batch_finalized", status: "Triggered" });

    const resolved = parseContractEvent(
      rawEvent(
        "batch_resolved",
        mapValue({
          batch_id: u64(7n),
          status: status("Expired"),
          evidence_hash: bytes32(EVIDENCE_HASH),
        }),
      ),
    );
    expect(resolved).toMatchObject({ type: "batch_resolved", status: "Expired" });
  });

  it("parses claim_paid", () => {
    const { strkey, scVal } = randomAddress();
    const parsed = parseContractEvent(
      rawEvent(
        "claim_paid",
        mapValue({
          batch_id: u64(7n),
          wallet: scVal,
          amount: i128(25_0000000n),
          leaf_hash: bytes32(LEAF_HASH),
        }),
      ),
    );
    expect(parsed).toMatchObject({
      type: "claim_paid",
      wallet: strkey,
      amount: 25_0000000n,
      leafHash: LEAF_HASH,
    });
  });

  it("parses oracle_rotated and pause_changed", () => {
    const rotated = parseContractEvent(
      rawEvent("oracle_rotated", mapValue({ signer_count: u32(3), threshold: u32(2) })),
    );
    expect(rotated).toMatchObject({ type: "oracle_rotated", signerCount: 3, threshold: 2 });

    const paused = parseContractEvent(
      rawEvent("pause_changed", mapValue({ enrollment_paused: bool(true) })),
    );
    expect(paused).toMatchObject({ type: "pause_changed", enrollmentPaused: true });
  });

  it("passes the ledger close time through", () => {
    const parsed = parseContractEvent({
      ...rawEvent("pause_changed", mapValue({ enrollment_paused: bool(true) })),
      ledgerClosedAt: "2026-04-02T00:00:00Z",
    });
    expect(parsed.ledgerClosedAt).toBe("2026-04-02T00:00:00Z");
  });

  it("fails closed on an unknown event version", () => {
    expectEventError(
      () => parseContractEvent(rawEvent("batch_created", mapValue({ batch_id: u64(7n) }), 2)),
      "UNKNOWN_EVENT_VERSION",
    );
  });

  it("fails closed on an unknown event name", () => {
    expectEventError(
      () => parseContractEvent(rawEvent("pool_upgraded", mapValue({}))),
      "UNKNOWN_EVENT",
    );
  });

  it("fails closed on a missing field", () => {
    expectEventError(
      () => parseContractEvent(rawEvent("batch_created", mapValue({ batch_id: u64(7n) }))),
      "MALFORMED_EVENT",
    );
  });

  it("fails closed on a wrong field type", () => {
    expectEventError(
      () =>
        parseContractEvent(
          rawEvent(
            "batch_created",
            mapValue({
              batch_id: u32(7),
              org_ref: bytes32(ORG_REF),
              grid_ref: bytes32(GRID_REF),
              liability: i128(1n),
              merkle_root: bytes32(MERKLE_ROOT),
              evaluation_ts: u64(1n),
              threshold_mm_x100: u32(1),
            }),
          ),
        ),
      "MALFORMED_EVENT",
    );
  });

  it("fails closed on an unknown status variant", () => {
    expectEventError(
      () =>
        parseContractEvent(
          rawEvent("batch_finalized", mapValue({ batch_id: u64(7n), status: status("Pending") })),
        ),
      "MALFORMED_EVENT",
    );
  });

  it("fails closed on bad XDR and topic count", () => {
    expectEventError(
      () => parseContractEvent({ topics: ["!!!", topics("x")[1]!], value: "!!!", ledger: 1, txHash: "t" }),
      "MALFORMED_EVENT",
    );
    expectEventError(
      () =>
        parseContractEvent({
          topics: [...topics("batch_created"), ...topics("batch_created")],
          value: mapValue({}),
          ledger: 1,
          txHash: "t",
        }),
      "MALFORMED_EVENT",
    );
  });
});
