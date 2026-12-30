import { NotImplementedError } from "@shambashield/shared";

/** Encrypt a farmer name or phone number with the KMS-held data key. */
export function encryptPii(_plaintext: string): never {
  throw new NotImplementedError("PII encryption");
}

/** Keyed hash for duplicate phone detection. Do not use plain SHA-256. */
export function hashPhone(_phone: string): never {
  throw new NotImplementedError("Phone hash");
}

/** Mask a phone number for default API views. */
export function maskPhone(phone: string): string {
  if (phone.length <= 5) {
    return "****";
  }
  return `${phone.slice(0, 3)}****${phone.slice(-2)}`;
}
