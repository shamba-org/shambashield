import { MM_X100_PER_MM } from "./constants.ts";

/** Rainfall in integer hundredths of a millimeter. 1 mm = 100. */
export type MmX100 = number;

const MM_AMOUNT = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/;

export function assertMmX100(value: number): MmX100 {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid rainfall value in mm_x100: ${value}`);
  }
  return value;
}

/** Parse a millimeter string into integer mm_x100 without floating point. */
export function parseMmToMmX100(value: string): MmX100 {
  const match = MM_AMOUNT.exec(value.trim());
  if (!match) {
    throw new RangeError(`Invalid rainfall amount: ${value}`);
  }
  const whole = Number(match[1] ?? "0");
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  return assertMmX100(whole * MM_X100_PER_MM + fraction);
}

/** Format mm_x100 as a millimeter string with up to two decimal places. */
export function formatMmX100(value: MmX100): string {
  assertMmX100(value);
  const whole = Math.trunc(value / MM_X100_PER_MM);
  const fraction = (value % MM_X100_PER_MM)
    .toString()
    .padStart(2, "0")
    .replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
}

/** The batch triggers only when rainfall is strictly below the threshold. */
export function isDroughtTriggered(
  rainfallMmX100: MmX100,
  thresholdMmX100: MmX100,
): boolean {
  assertMmX100(rainfallMmX100);
  assertMmX100(thresholdMmX100);
  return rainfallMmX100 < thresholdMmX100;
}
