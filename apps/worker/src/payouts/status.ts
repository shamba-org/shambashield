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

/**
 * A terminal cash-out never moves back to pending, and paid only moves to
 * reversed. Same-status redelivery is allowed so partner retries are safe.
 */
export function canApplyStatus(
  current: string,
  next: CashoutRequest["status"],
): boolean {
  if (current === next) {
    return true;
  }
  if (current === "pending") {
    return true;
  }
  if (current === "paid") {
    return next === "reversed";
  }
  return false;
}

/** Previous statuses that may move to this non-reversed status. */
export function allowedPreviousStatuses(
  next: Exclude<CashoutRequest["status"], "reversed">,
): Array<"pending" | "paid" | "failed"> {
  switch (next) {
    case "pending":
      return ["pending"];
    case "paid":
      return ["pending", "paid"];
    case "failed":
      return ["pending", "failed"];
  }
}

/** Map provider status text to the stored cash-out status. Unknown text throws. */
export function mapAnchorStatus(providerStatus: string): CashoutRequest["status"] {
  const mapped = STATUS_MAP[providerStatus.trim().toLowerCase()];
  if (!mapped) {
    throw new RangeError(`unknown anchor status ${JSON.stringify(providerStatus)}.`);
  }
  return mapped;
}
