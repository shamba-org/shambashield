import { describe, expect, it } from "vitest";
import { gridRefFor, orgRefFor } from "../src/refs.ts";

describe("chain references", () => {
  it("pins the org and grid vectors", async () => {
    await expect(orgRefFor("test-org-id")).resolves.toBe(
      "4ce02488fdf5309866883ee9cdd6e3139d61ab9c7c8e72fd905c8a9e40b24971",
    );
    await expect(gridRefFor("chirps-0.05:1234:5678")).resolves.toBe(
      "b42d5b8f9725ca9d6dc3c30469c21d7c77fe732833c1d75023369a85658a42c4",
    );
  });

  it("separates domains and normalizes org IDs", async () => {
    const org = await orgRefFor("same-value");
    const grid = await gridRefFor("same-value");
    expect(org).not.toBe(grid);
    await expect(orgRefFor("  Test-Org-ID ")).resolves.toBe(await orgRefFor("test-org-id"));
  });

  it("rejects empty IDs", async () => {
    await expect(orgRefFor("  ")).rejects.toThrow(RangeError);
    await expect(gridRefFor("")).rejects.toThrow(RangeError);
  });
});
