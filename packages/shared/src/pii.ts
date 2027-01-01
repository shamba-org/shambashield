import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";

const IV_BYTES = 12;
const KEY_PATTERN = /^[0-9a-fA-F]{64}$/;
const VERSION_PATTERN = /^v\d+$/;

function isLocalRuntime(): boolean {
  const nodeEnv = process.env["NODE_ENV"];
  return nodeEnv === undefined || nodeEnv === "development" || nodeEnv === "test";
}

function parseKey(envName: string, raw: string): Buffer {
  if (!KEY_PATTERN.test(raw)) {
    throw new Error(`${envName} must be 64 hexadecimal characters.`);
  }
  return Buffer.from(raw, "hex");
}

function readSingleKey(envName: string, devSeed: string): Buffer {
  const raw = process.env[envName]?.trim();
  if (raw) {
    return parseKey(envName, raw);
  }
  if (!isLocalRuntime()) {
    throw new Error(`${envName} is required outside local development.`);
  }
  // Local fake-data fallback only. Production requires explicit keys.
  return createHash("sha256").update(devSeed).digest();
}

function versionNumber(version: string): number {
  return Number(version.slice(1));
}

interface PiiKeyring {
  active: string;
  keys: Map<string, Buffer>;
}

function encryptionKeyring(): PiiKeyring {
  const rawRing = process.env["PII_ENCRYPTION_KEYS"]?.trim();
  if (rawRing) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawRing);
    } catch {
      throw new Error("PII_ENCRYPTION_KEYS must be a JSON object of version to 64-hex key.");
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("PII_ENCRYPTION_KEYS must be a JSON object of version to 64-hex key.");
    }
    const keys = new Map<string, Buffer>();
    for (const [version, value] of Object.entries(parsed)) {
      if (!VERSION_PATTERN.test(version) || typeof value !== "string") {
        throw new Error(`PII_ENCRYPTION_KEYS.${version} must be a 64-hex key under a vN version.`);
      }
      keys.set(version, parseKey(`PII_ENCRYPTION_KEYS.${version}`, value.trim()));
    }
    if (keys.size === 0) {
      throw new Error("PII_ENCRYPTION_KEYS must contain at least one key.");
    }
    const requested = process.env["PII_ENCRYPTION_KEY_VERSION"]?.trim();
    const active =
      requested ||
      [...keys.keys()].sort((left, right) => versionNumber(right) - versionNumber(left))[0]!;
    if (!keys.has(active)) {
      throw new Error("PII_ENCRYPTION_KEY_VERSION must name a key in PII_ENCRYPTION_KEYS.");
    }
    return { active, keys };
  }
  const key = readSingleKey("PII_ENCRYPTION_KEY", "shambashield-local-fake-pii-encryption");
  return { active: "v1", keys: new Map([["v1", key]]) };
}

function phoneHashKey(): Buffer {
  return readSingleKey("PHONE_HASH_KEY", "shambashield-local-fake-phone-hash");
}

/** Name of the key version used for new PII ciphertexts. */
export function activePiiKeyVersion(): string {
  return encryptionKeyring().active;
}

/** Key versions currently configured for reads and re-encryption. */
export function configuredPiiKeyVersions(): string[] {
  return [...encryptionKeyring().keys.keys()].sort(
    (left, right) => versionNumber(left) - versionNumber(right),
  );
}

/** Encrypt a farmer name or phone number with the active application data key. */
export function encryptPii(plaintext: string): string {
  const keyring = encryptionKeyring();
  const key = keyring.keys.get(keyring.active);
  if (!key) {
    throw new Error("Active PII encryption key is missing.");
  }
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    keyring.active,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Decrypt a stored AES-256-GCM value, including values from previous key versions. */
export function decryptPii(ciphertext: string): string {
  const parts = ciphertext.split(".");
  const version = parts[0] ?? "";
  if (parts.length !== 4 || !VERSION_PATTERN.test(version)) {
    throw new Error("Unsupported PII ciphertext format.");
  }
  const key = encryptionKeyring().keys.get(version);
  if (!key) {
    throw new Error(`PII encryption key ${version} is not configured.`);
  }
  const iv = Buffer.from(parts[1] ?? "", "base64url");
  const tag = Buffer.from(parts[2] ?? "", "base64url");
  const encrypted = Buffer.from(parts[3] ?? "", "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/**
 * Decrypt a value with its existing key version and encrypt it again with
 * the active key version. Values already on the active version are unchanged.
 */
export function reencryptPii(ciphertext: string): string {
  const keyring = encryptionKeyring();
  const version = ciphertext.split(".")[0] ?? "";
  if (version === keyring.active) {
    return ciphertext;
  }
  const plaintext = decryptPii(ciphertext);
  return encryptPii(plaintext);
}

/** Keyed hash for duplicate phone detection. Do not use plain SHA-256. */
export function hashPhone(phone: string): string {
  return createHmac("sha256", phoneHashKey()).update(phone.trim()).digest("hex");
}

/** Mask a name for lower-privilege views. */
export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "***";
  }
  return parts.map((part) => `${part[0]}***`).join(" ");
}

/** Mask a phone number for default API views. */
export function maskPhone(phone: string): string {
  if (phone.length <= 5) {
    return "****";
  }
  return `${phone.slice(0, 3)}****${phone.slice(-2)}`;
}
