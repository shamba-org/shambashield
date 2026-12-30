import { StrKey } from "@stellar/stellar-sdk";

/** Decode a Stellar account address into its 32-byte Ed25519 public key. */
export function accountAddressToBytes(address: string): Uint8Array<ArrayBuffer> {
  const bytes = StrKey.decodeEd25519PublicKey(address);
  return Uint8Array.from(bytes);
}
