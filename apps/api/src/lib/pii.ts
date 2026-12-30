import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";

const IV_BYTES = 12;
const PREFIX = "v1";

function readKey(envName: string, devSeed: string): Buffer {
  const raw = process.env[envName]?.trim();
  if (raw) {
    if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
      throw new Error(`${envName} must be 64 hexadecimal characters.`);
    }
    return Buffer.from(raw, "hex");
  }
  if (process.env["NODE_ENV"] === "production") {
    throw new Error(`${envName} is required in production.`);
  }
  // Local fake-data fallback only. Production requires explicit keys.
  return createHash("sha256").update(devSeed).digest();
}

function encryptionKey(): Buffer {
  return readKey("PII_ENCRYPTION_KEY", "shambashield-local-fake-pii-encryption");
}

function phoneHashKey(): Buffer {
  return readKey("PHONE_HASH_KEY", "shambashield-local-fake-phone-hash");
}

/** Encrypt a farmer name or phone number with the application data key. */
export function encryptPii(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Decrypt a stored AES-256-GCM value. */
export function decryptPii(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Unsupported PII ciphertext format.");
  }
  const iv = Buffer.from(parts[1] ?? "", "base64url");
  const tag = Buffer.from(parts[2] ?? "", "base64url");
  const encrypted = Buffer.from(parts[3] ?? "", "base64url");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/** Keyed hash for duplicate phone detection. Do not use plain SHA-256. */
export function hashPhone(phone: string): string {
  return createHmac("sha256", phoneHashKey()).update(phone.trim()).digest("hex");
}

/** Mask a phone number for default API views. */
export function maskPhone(phone: string): string {
  if (phone.length <= 5) {
    return "****";
  }
  return `${phone.slice(0, 3)}****${phone.slice(-2)}`;
}
