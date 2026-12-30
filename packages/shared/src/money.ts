import { MAX_BATCH_SIZE, STROOPS_PER_USDC } from "./constants.ts";

/** Integer USDC stroops. 1 USDC = 10_000_000 stroops. */
export type Stroops = bigint;

const USDC_AMOUNT = /^(0|[1-9]\d*)(?:\.(\d{1,7}))?$/;

/** Parse a decimal USDC string into integer stroops without floating point. */
export function parseUsdcToStroops(value: string): Stroops {
  const match = USDC_AMOUNT.exec(value.trim());
  if (!match) {
    throw new RangeError(`Invalid USDC amount: ${value}`);
  }
  const whole = BigInt(match[1] ?? "0");
  const fraction = (match[2] ?? "").padEnd(7, "0");
  return whole * STROOPS_PER_USDC + BigInt(fraction);
}

/** Format integer stroops as a USDC decimal string. Trailing zeros are removed. */
export function formatUsdcFromStroops(stroops: Stroops): string {
  if (stroops < 0n) {
    throw new RangeError("USDC amount cannot be negative.");
  }
  const whole = stroops / STROOPS_PER_USDC;
  const fraction = (stroops % STROOPS_PER_USDC)
    .toString()
    .padStart(7, "0")
    .replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
}

/** Batch liability in stroops: payout per farmer times enrolled farmers. */
export function computeBatchLiability(
  payoutStroops: Stroops,
  enrollmentCount: number,
): Stroops {
  if (payoutStroops <= 0n) {
    throw new RangeError("Payout amount must be greater than zero.");
  }
  if (!Number.isInteger(enrollmentCount) || enrollmentCount <= 0) {
    throw new RangeError("Enrollment count must be a positive integer.");
  }
  if (enrollmentCount > MAX_BATCH_SIZE) {
    throw new RangeError(`Enrollment count cannot exceed ${MAX_BATCH_SIZE}.`);
  }
  return payoutStroops * BigInt(enrollmentCount);
}
