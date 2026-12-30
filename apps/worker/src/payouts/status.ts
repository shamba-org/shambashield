import type { CashoutRequest } from "@shambashield/shared";

const STATUS_MAP: Record<string, CashoutRequest["status"]> = {
  pending: "pending",
  processing: "pending",
  queued: "pending",
  paid: "paid",
  completed: "paid",
  success: "paid",
  settled: "paid",
  failed: "failed",
  declined: "failed",
  error: "failed",
  cancelled: "failed",
  reversed: "reversed",
  refunded: "reversed",
  recalled: "reversed",
};

/** Map provider status text to the stored cash-out status. Unknown text throws. */
export function mapAnchorStatus(providerStatus: string): CashoutRequest["status"] {
  const mapped = STATUS_MAP[providerStatus.trim().toLowerCase()];
  if (!mapped) {
    throw new RangeError(`unknown anchor status ${JSON.stringify(providerStatus)}.`);
  }
  return mapped;
}
