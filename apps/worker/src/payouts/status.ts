import { NotImplementedError } from "@shambashield/shared";
import type { CashoutRequest } from "@shambashield/shared";

/** Map provider status text to the stored cash-out status. */
export function mapAnchorStatus(_providerStatus: string): CashoutRequest["status"] {
  throw new NotImplementedError("mapAnchorStatus");
}
