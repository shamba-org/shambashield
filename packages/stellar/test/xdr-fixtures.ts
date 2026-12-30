import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";

/** Shared XDR builders for Stellar package tests. Not a test file. */

export function scvU64(value: bigint): xdr.ScVal {
  return nativeToScVal(value, { type: "u64" });
}

export function scvU32(value: number): xdr.ScVal {
  return nativeToScVal(value, { type: "u32" });
}

export function scvI128(value: bigint): xdr.ScVal {
  return nativeToScVal(value, { type: "i128" });
}

export function scvBool(value: boolean): xdr.ScVal {
  return nativeToScVal(value, { type: "bool" });
}

export function scvSymbol(name: string): xdr.ScVal {
  return nativeToScVal(name, { type: "symbol" });
}

export function scvBytes32(hex: string): xdr.ScVal {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return nativeToScVal(bytes, { type: "bytes" });
}

export function scvMap(entries: Record<string, xdr.ScVal>): xdr.ScVal {
  const list = Object.entries(entries).map(
    ([key, val]) => new xdr.ScMapEntry({ key: scvSymbol(key), val }),
  );
  return new xdr.ScValMap(list);
}

export function scvVec(items: xdr.ScVal[]): xdr.ScVal {
  return new xdr.ScValVec(items);
}

export function scvStatus(name: string): xdr.ScVal {
  return scvVec([scvSymbol(name)]);
}

export function scvOption(value: xdr.ScVal | null): xdr.ScVal {
  return scvVec(value === null ? [] : [value]);
}

export function randomAccount(): { strkey: string; scVal: xdr.ScVal } {
  const strkey = Keypair.random().publicKey();
  return { strkey, scVal: Address.fromString(strkey).toScVal() };
}

export function fixedContract(fill: number): { strkey: string; scVal: xdr.ScVal } {
  const address = Address.contract(new Uint8Array(32).fill(fill));
  return { strkey: address.toString(), scVal: address.toScVal() };
}

export function instanceWith(entries: Array<[xdr.ScVal, xdr.ScVal]>): xdr.ScContractInstance {
  return new xdr.ScContractInstance({
    executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32).fill(1)),
    storage: entries.map(([key, val]) => new xdr.ScMapEntry({ key, val })),
  });
}

export const ORG_REF = "11".repeat(32);
export const GRID_REF = "22".repeat(32);
export const MERKLE_ROOT = "33".repeat(32);
export const DATA_HASH = "44".repeat(32);
export const LEAF_HASH = "77".repeat(32);
export const SIGNER_1 = "aa".repeat(32);
export const SIGNER_2 = "bb".repeat(32);
export const SIGNER_3 = "cc".repeat(32);

export function configMap(): xdr.ScVal {
  return scvMap({
    admin: randomAccount().scVal,
    capital_provider: randomAccount().scVal,
    pause_guardian: randomAccount().scVal,
    risk_challenger: randomAccount().scVal,
    usdc: fixedContract(5).scVal,
    oracle_signers: scvVec([scvBytes32(SIGNER_1), scvBytes32(SIGNER_2), scvBytes32(SIGNER_3)]),
    oracle_threshold: scvU32(2),
    challenge_window_secs: scvU64(172_800n),
    manual_grace_secs: scvU64(604_800n),
    enrollment_paused: scvBool(false),
    open_proposals: scvU32(0),
  });
}

export function batchMap(): xdr.ScVal {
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

export function sacBalanceMap(amount: bigint, authorized: boolean): xdr.ScVal {
  return scvMap({
    amount: scvI128(amount),
    authorized: scvBool(authorized),
    clawback: scvBool(false),
  });
}

export function dataLedgerKey(key: xdr.ScVal): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.contract(new Uint8Array(32).fill(2)).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

export function dataEntry(key: xdr.ScVal, val: xdr.ScVal): xdr.LedgerEntryData {
  return xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: Address.contract(new Uint8Array(32).fill(2)).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
      val,
    }),
  );
}
