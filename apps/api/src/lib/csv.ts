import { NotImplementedError } from "@shambashield/shared";
import type { FarmerInput } from "@shambashield/shared";

/**
 * Parse an uploaded farmer CSV as data only.
 * Never execute formulas or render cell content as HTML.
 */
export function parseFarmerCsv(_csv: string): FarmerInput[] {
  throw new NotImplementedError("Farmer CSV import");
}
