import { describe, expect, it } from "vitest";
import { Address, Keypair } from "@stellar/stellar-sdk";
import { accountAddressToBytes, contractAddressToBytes } from "../src/addresses.ts";

describe("address decoding", () => {
  it("roundtrips account and contract addresses", () => {
    const account = Keypair.random().publicKey();
    expect(accountAddressToBytes(account)).toHaveLength(32);
    const bytes = Uint8Array.from(Array.from({ length: 32 }, (_, index) => index + 1));
    const contract = Address.contract(bytes).toString();
    expect(contractAddressToBytes(contract)).toStrictEqual(bytes);
  });

  it("rejects mismatched address types", () => {
    const account = Keypair.random().publicKey();
    expect(() => contractAddressToBytes(account)).toThrow();
    const bytes = new Uint8Array(32).fill(9);
    expect(() => accountAddressToBytes(Address.contract(bytes).toString())).toThrow();
  });
});
