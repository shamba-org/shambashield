import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { assertHex32, type Hex32 } from "@shambashield/shared";
import type { StellarNetwork } from "@shambashield/stellar";

/** Ask independent signers for signatures. Private keys never enter this service. */

export interface OracleSignerEndpoint {
  /** Signer URL, or `local:<name>` for a testnet/dev key held in config. */
  url: string;
  /** Expected signer Ed25519 public key. Responses must name this key. */
  signer: string;
}

export interface SignatureRequest {
  payloadHash: Hex32;
  contractId: string;
  /** On-chain batch ID as a decimal string (JSON-safe). */
  batchId: string;
  rainfallMmX100: number;
  dataHash: Hex32;
  /** Observed Unix seconds as a decimal string. */
  observedAt: string;
}

export interface CollectedSignature {
  signer: Hex32;
  /** Ed25519 signature as 128 hex characters. */
  signature: string;
}

export interface SignerClientDeps {
  network: StellarNetwork;
  endpoints: readonly OracleSignerEndpoint[];
  /** Local seeds by lowercase pubkey hex. Refused on mainnet. */
  localKeys?: ReadonlyMap<string, string>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export type SignerErrorCode = "BAD_CONFIG" | "INSUFFICIENT_SIGNATURES";

export class SignerError extends Error {
  readonly code: SignerErrorCode;

  constructor(code: SignerErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SignerError";
    this.code = code;
  }
}

/** The contract requires two of three oracle signatures. */
export const REQUIRED_SIGNATURES = 2;
export const EXPECTED_SIGNERS = 3;
const DEFAULT_TIMEOUT_MS = 10_000;
const HEX64 = /^[0-9a-fA-F]{64}$/;
const HEX128 = /^[0-9a-fA-F]{128}$/;
/** PKCS#8 DER prefix that turns a 32-byte Ed25519 seed into a private key. */
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function validateEndpoints(endpoints: readonly OracleSignerEndpoint[]): void {
  if (endpoints.length !== EXPECTED_SIGNERS) {
    throw new SignerError(
      "BAD_CONFIG",
      `oracle needs exactly ${EXPECTED_SIGNERS} signer endpoints (got ${endpoints.length}).`,
    );
  }
  const seen = new Set<string>();
  for (const [index, endpoint] of endpoints.entries()) {
    if (!endpoint.url || endpoint.url.trim() === "") {
      throw new SignerError("BAD_CONFIG", `signer endpoint ${index} has no URL.`);
    }
    if (!HEX64.test(endpoint.signer)) {
      throw new SignerError("BAD_CONFIG", `signer endpoint ${index} has an invalid pubkey.`);
    }
    const normalized = endpoint.signer.toLowerCase();
    if (seen.has(normalized)) {
      throw new SignerError("BAD_CONFIG", "signer endpoints must name distinct keys.");
    }
    seen.add(normalized);
  }
}

function signLocally(
  payloadHash: Hex32,
  seedHex: string,
  expectedSigner: string,
): CollectedSignature {
  if (!HEX64.test(seedHex)) {
    throw new Error("local seed must be 64 hex characters.");
  }
  const privateKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seedHex, "hex")]),
    format: "der",
    type: "pkcs8",
  });
  const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
  const derived = Buffer.from(spki.subarray(-32)).toString("hex");
  if (derived.toLowerCase() !== expectedSigner.toLowerCase()) {
    throw new Error("local key does not match the endpoint signer.");
  }
  const signature = sign(null, Buffer.from(payloadHash, "hex"), privateKey);
  return { signer: expectedSigner.toLowerCase() as Hex32, signature: signature.toString("hex") };
}

async function signRemotely(
  endpoint: OracleSignerEndpoint,
  request: SignatureRequest,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<CollectedSignature> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(endpoint.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as { signer?: unknown; signature?: unknown };
    if (typeof data?.signer !== "string" || !HEX64.test(data.signer)) {
      throw new Error("invalid signer in response.");
    }
    if (typeof data?.signature !== "string" || !HEX128.test(data.signature)) {
      throw new Error("invalid signature in response.");
    }
    if (data.signer.toLowerCase() !== endpoint.signer.toLowerCase()) {
      throw new Error("response names a different signer than the endpoint.");
    }
    return { signer: data.signer.toLowerCase() as Hex32, signature: data.signature.toLowerCase() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Collect two of three oracle signatures for an observation payload.
 * Tries every endpoint in order and returns the first two valid,
 * distinct signatures. Throws when fewer than two signers respond
 * correctly.
 */
export async function requestOracleSignatures(
  request: SignatureRequest,
  deps: SignerClientDeps,
): Promise<CollectedSignature[]> {
  assertHex32(request.payloadHash, "payloadHash");
  assertHex32(request.dataHash, "dataHash");
  validateEndpoints(deps.endpoints);
  if (deps.network === "mainnet" && deps.endpoints.some((endpoint) => endpoint.url.startsWith("local:"))) {
    throw new SignerError("BAD_CONFIG", "local signer keys are refused on mainnet.");
  }
  const fetchFn = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const collected: CollectedSignature[] = [];
  const failures: string[] = [];
  for (const endpoint of deps.endpoints) {
    try {
      const signature = endpoint.url.startsWith("local:")
        ? signLocally(
            request.payloadHash,
            deps.localKeys?.get(endpoint.signer.toLowerCase()) ?? "",
            endpoint.signer,
          )
        : await signRemotely(endpoint, request, fetchFn, timeoutMs);
      if (!collected.some((entry) => entry.signer === signature.signer)) {
        collected.push(signature);
      }
      if (collected.length >= REQUIRED_SIGNATURES) {
        break;
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      failures.push(`${endpoint.url}: ${detail}`);
    }
  }
  if (collected.length < REQUIRED_SIGNATURES) {
    throw new SignerError(
      "INSUFFICIENT_SIGNATURES",
      `only ${collected.length} of ${REQUIRED_SIGNATURES} required signatures collected (${failures.join("; ")}).`,
    );
  }
  return collected;
}
