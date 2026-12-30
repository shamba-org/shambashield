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
