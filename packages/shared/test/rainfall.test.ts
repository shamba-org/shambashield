import { describe, expect, it } from "vitest";
import {
  formatMmX100,
  isDroughtTriggered,
  parseMmToMmX100,
} from "../src/rainfall.ts";

describe("rainfall helpers", () => {
  it("parses and formats mm_x100", () => {
    expect(parseMmToMmX100("123.45")).toBe(12_345);
    expect(parseMmToMmX100("0.1")).toBe(10);
    expect(formatMmX100(12_345)).toBe("123.45");
  });

  it("triggers only when rainfall is strictly below the threshold", () => {
    expect(isDroughtTriggered(9_999, 10_000)).toBe(true);
    expect(isDroughtTriggered(10_000, 10_000)).toBe(false);
    expect(isDroughtTriggered(10_001, 10_000)).toBe(false);
  });

  it("rejects negative and non-integer values", () => {
    expect(() => parseMmToMmX100("-1")).toThrow(RangeError);
    expect(() => formatMmX100(1.5)).toThrow(RangeError);
  });
});
