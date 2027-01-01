import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  activePiiKeyVersion,
  configuredPiiKeyVersions,
  decryptPii,
  encryptPii,
  reencryptPii,
} from "../src/pii.ts";

const OLD_ENV = { ...process.env };
const KEY_V1 = "11".repeat(32);
const KEY_V2 = "22".repeat(32);

beforeEach(() => {
  process.env["NODE_ENV"] = "test";
  delete process.env["PII_ENCRYPTION_KEY"];
  process.env["PII_ENCRYPTION_KEYS"] = JSON.stringify({ v1: KEY_V1, v2: KEY_V2 });
  process.env["PII_ENCRYPTION_KEY_VERSION"] = "v1";
});

afterEach(() => {
  process.env = { ...OLD_ENV };
});

describe("PII key ring", () => {
  it("encrypts with the active version and decrypts old versions", () => {
    expect(activePiiKeyVersion()).toBe("v1");
    expect(configuredPiiKeyVersions()).toStrictEqual(["v1", "v2"]);
    const oldCiphertext = encryptPii("+254700000001");
    expect(oldCiphertext.startsWith("v1.")).toBe(true);

    process.env["PII_ENCRYPTION_KEY_VERSION"] = "v2";
    expect(activePiiKeyVersion()).toBe("v2");
    expect(decryptPii(oldCiphertext)).toBe("+254700000001");

    const newCiphertext = encryptPii("+254700000001");
    expect(newCiphertext.startsWith("v2.")).toBe(true);
    expect(decryptPii(newCiphertext)).toBe("+254700000001");
  });

  it("re-encrypts old ciphertext under the active key version", () => {
    const oldCiphertext = encryptPii("Amina Wanjiku");
    process.env["PII_ENCRYPTION_KEY_VERSION"] = "v2";

    const rotated = reencryptPii(oldCiphertext);
    expect(rotated.startsWith("v2.")).toBe(true);
    expect(rotated).not.toBe(oldCiphertext);
    expect(decryptPii(rotated)).toBe("Amina Wanjiku");
    expect(reencryptPii(rotated)).toBe(rotated);
  });

  it("rejects a key version that is not configured", () => {
    process.env["PII_ENCRYPTION_KEY_VERSION"] = "v3";
    expect(() => encryptPii("Amina Wanjiku")).toThrow(/must name a key/i);
  });
});
