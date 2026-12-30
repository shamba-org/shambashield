import { describe, expect, it } from "vitest";
import {
  computeBatchLiability,
  formatUsdcFromStroops,
  parseUsdcToStroops,
} from "../src/money.ts";

describe("USDC stroop helpers", () => {
  it("parses decimal USDC without floating point", () => {
    expect(parseUsdcToStroops("10")).toBe(100_000_000n);
    expect(parseUsdcToStroops("0.0000001")).toBe(1n);
    expect(parseUsdcToStroops("25.5")).toBe(255_000_000n);
  });

  it("formats stroops as decimal USDC", () => {
    expect(formatUsdcFromStroops(100_000_000n)).toBe("10");
    expect(formatUsdcFromStroops(255_000_000n)).toBe("25.5");
    expect(formatUsdcFromStroops(1n)).toBe("0.0000001");
  });

  it("rejects invalid amounts", () => {
    expect(() => parseUsdcToStroops("10.12345678")).toThrow(RangeError);
    expect(() => parseUsdcToStroops("-1")).toThrow(RangeError);
  });

  it("computes batch liability and checks bounds", () => {
    expect(computeBatchLiability(100_000_000n, 250)).toBe(25_000_000_000n);
    expect(() => computeBatchLiability(0n, 1)).toThrow(RangeError);
    expect(() => computeBatchLiability(1n, 0)).toThrow(RangeError);
    expect(() => computeBatchLiability(1n, 2_001)).toThrow(RangeError);
  });
});
