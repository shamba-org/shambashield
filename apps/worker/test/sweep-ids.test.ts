import { describe, expect, it, vi } from "vitest";
import { sweepIds } from "../src/lib/jobs.ts";

describe("sweepIds", () => {
  it("runs every id and reports no failures", async () => {
    const seen: string[] = [];
    const outcome = await sweepIds("test-job", ["a", "b"], async (id) => {
      seen.push(id);
    });
    expect(seen).toStrictEqual(["a", "b"]);
    expect(outcome).toStrictEqual({ processed: 2, failed: 0 });
  });

  it("isolates one failure and keeps sweeping", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const seen: string[] = [];
      const outcome = await sweepIds("test-job", ["poison", "healthy"], async (id) => {
        seen.push(id);
        if (id === "poison") {
          throw new Error("boom");
        }
      });
      expect(seen).toStrictEqual(["poison", "healthy"]);
      expect(outcome).toStrictEqual({ processed: 2, failed: 1 });
      expect(error).toHaveBeenCalledOnce();
      expect(String(error.mock.calls[0]?.[0])).toContain("poison");
    } finally {
      error.mockRestore();
    }
  });
});
