import { describe, expect, it } from "vitest";
import { toLocalDateString } from "../src/time.ts";

describe("toLocalDateString", () => {
  it("formats UTC midnight in eastern timezones", () => {
    expect(toLocalDateString(new Date("2026-03-01T00:30:00Z"), "Africa/Dar_es_Salaam")).toBe(
      "2026-03-01",
    );
  });

  it("rolls back to the previous day west of UTC", () => {
    expect(toLocalDateString(new Date("2026-03-01T00:30:00Z"), "America/New_York")).toBe(
      "2026-02-28",
    );
  });

  it("rejects bad dates and timezones", () => {
    expect(() => toLocalDateString(new Date("nope"), "UTC")).toThrow(RangeError);
    expect(() => toLocalDateString(new Date("2026-03-01T00:00:00Z"), "Mars/Olympus")).toThrow(
      RangeError,
    );
  });
});
