import type { Hex32 } from "./merkle.ts";

export const ORG_REF_DOMAIN = "SHAMBA_ORG_V1";
export const GRID_REF_DOMAIN = "SHAMBA_GRID_V1";

async function sha256Hex(data: string): Promise<Hex32> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(data),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("") as Hex32;
}

/**
 * On-chain organization reference: SHA-256("SHAMBA_ORG_V1" || orgId).
 * The ID is lowercased and trimmed so formatting drift cannot fork the
 * reference. Only the hash reaches the chain, never the raw ID.
 */
export async function orgRefFor(orgId: string): Promise<Hex32> {
  const normalized = orgId.trim().toLowerCase();
  if (!normalized) {
    throw new RangeError("orgId must be non-empty.");
  }
  return sha256Hex(ORG_REF_DOMAIN + normalized);
}

/**
 * On-chain grid reference: SHA-256("SHAMBA_GRID_V1" || gridCellId).
 * Grid cell IDs are case-sensitive and used verbatim.
 */
export async function gridRefFor(gridCellId: string): Promise<Hex32> {
  if (!gridCellId || gridCellId.trim() === "") {
    throw new RangeError("gridCellId must be non-empty.");
  }
  return sha256Hex(GRID_REF_DOMAIN + gridCellId);
}
