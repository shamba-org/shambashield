/** UTC Unix time in seconds. */
export type UnixSeconds = number;

export function isUnixSeconds(value: number): value is UnixSeconds {
  return Number.isSafeInteger(value) && value >= 0;
}

export function toUnixSeconds(date: Date): UnixSeconds {
  const millis = date.getTime();
  if (!Number.isFinite(millis)) {
    throw new RangeError("Invalid date.");
  }
  return Math.floor(millis / 1000);
}

export function isValidIanaTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
