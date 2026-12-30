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

/** Format a timestamp as a local YYYY-MM-DD calendar date in an IANA timezone. */
export function toLocalDateString(date: Date, timezone: string): string {
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError("Invalid date.");
  }
  if (!isValidIanaTimeZone(timezone)) {
    throw new RangeError(`Invalid IANA timezone: ${timezone}`);
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
