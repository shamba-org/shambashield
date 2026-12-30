import { readFileSync } from "node:fs";
import { verifyMerkleProof } from "@shambashield/shared";
import { describe, expect, it } from "vitest";
import { CsvImportError, parseFarmerCsv } from "../src/lib/csv.ts";
import { gridCellForCoordinates } from "../src/lib/grid.ts";
import {
  buildPayoutTree,
  localPreviewBatchId,
  verifyPayoutProof,
} from "../src/services/batch-builder.ts";

const fixtureCsv = readFileSync(
  new URL("../../../tests/fixtures/farmers.csv", import.meta.url),
  "utf8",
);

const WALLET_A = "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR";
const WALLET_B = "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U";
const WALLET_C = "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG";

describe("farmer CSV import", () => {
  it("parses the shared fake farmer fixture", () => {
    const farmers = parseFarmerCsv(fixtureCsv);
    expect(farmers).toHaveLength(5);
    expect(farmers[0]?.externalRef).toBe("FARM-001");
    expect(farmers[0]?.fullName).toBe("Amina Wanjala");
    expect(farmers[0]?.consent.method).toBe("oral");
  });

  it("handles quoted commas and keeps formula text as data", () => {
    const csv = [
      "external_ref,full_name,phone,lat,lon,payout_address,payout_provider,consent_version,consent_language,consent_method,consent_captured_at",
      `FARM-900,"Mwangi, Demo",+254700000900,1.52,37.24,${WALLET_A},demo-wallet,v1,en,written,2026-12-01T09:00:00Z`,
      `FARM-901,=1+1,+254700000901,1.52,37.24,${WALLET_B},demo-wallet,v1,en,oral,2026-12-01T09:00:00Z`,
    ].join("\n");
    const farmers = parseFarmerCsv(csv);
    expect(farmers[0]?.fullName).toBe("Mwangi, Demo");
    expect(farmers[1]?.fullName).toBe("=1+1");
  });

  it("reports the row number for invalid data", () => {
    const csv = [
      "external_ref,full_name,phone,lat,lon,payout_address,payout_provider,consent_version,consent_language,consent_method,consent_captured_at",
      `FARM-900,Demo One,+254700000900,1.52,37.24,${WALLET_A},demo-wallet,v1,en,written,2026-12-01T09:00:00Z`,
      `FARM-901,Demo Two,not-a-phone,1.52,37.24,${WALLET_B},demo-wallet,v1,en,oral,2026-12-01T09:00:00Z`,
    ].join("\n");
    expect(() => parseFarmerCsv(csv)).toThrow(CsvImportError);
    try {
      parseFarmerCsv(csv);
    } catch (error) {
      expect(error).toBeInstanceOf(CsvImportError);
      if (error instanceof CsvImportError) {
        expect(error.errors[0]?.row).toBe(3);
      }
    }
  });

  it("rejects a CSV with missing columns", () => {
    expect(() => parseFarmerCsv("external_ref,full_name\nFARM-1,Demo")).toThrow(
      CsvImportError,
    );
  });

  it("rejects a payout address with an invalid Stellar checksum", () => {
    const badWallet = `${WALLET_A.slice(0, -1)}S`;
    const csv = [
      "external_ref,full_name,phone,lat,lon,payout_address,payout_provider,consent_version,consent_language,consent_method,consent_captured_at",
      `FARM-902,Demo Bad Wallet,+254700000902,1.52,37.24,${badWallet},demo-wallet,v1,en,written,2026-12-01T09:00:00Z`,
    ].join("\n");
    expect(() => parseFarmerCsv(csv)).toThrow(CsvImportError);
    try {
      parseFarmerCsv(csv);
    } catch (error) {
      expect(error).toBeInstanceOf(CsvImportError);
      if (error instanceof CsvImportError) {
        expect(error.errors[0]?.message).toContain("payout_address");
      }
    }
  });
});

describe("rainfall grid mapping", () => {
  it("maps the fake farmer coordinates to one 0.05-degree grid cell", () => {
    const cells = new Set([
      gridCellForCoordinates(1.52, 37.24),
      gridCellForCoordinates(1.521, 37.241),
      gridCellForCoordinates(1.524, 37.244),
    ]);
    expect([...cells]).toEqual(["chirps-0.05:1830:4344"]);
  });

  it("rejects out-of-range coordinates", () => {
    expect(() => gridCellForCoordinates(91, 37)).toThrow(RangeError);
    expect(() => gridCellForCoordinates(1, 181)).toThrow(RangeError);
  });
});

describe("local payout Merkle preview", () => {
  it("builds verifiable proofs and rejects duplicate wallets", async () => {
    const batchId = localPreviewBatchId("018f0000-0000-7000-8000-000000000001");
    const entries = [
      { farmerId: "a", wallet: WALLET_A, payoutAmountStroops: 100_000_000n },
      { farmerId: "b", wallet: WALLET_B, payoutAmountStroops: 100_000_000n },
      { farmerId: "c", wallet: WALLET_C, payoutAmountStroops: 100_000_000n },
    ];
    const tree = await buildPayoutTree(batchId, entries);
    expect(tree.root).toMatch(/^[0-9a-f]{64}$/);
    for (const entry of entries) {
      const leaf = tree.leaves.get(entry.farmerId);
      const proof = tree.proofs.get(entry.farmerId);
      expect(leaf).toBeDefined();
      expect(proof).toBeDefined();
      if (leaf !== undefined && proof !== undefined) {
        expect(await verifyMerkleProof({ leaf, proof, root: tree.root })).toBe(true);
      }
    }
    await expect(
      buildPayoutTree(batchId, [
        { farmerId: "a", wallet: WALLET_A, payoutAmountStroops: 100_000_000n },
        { farmerId: "b", wallet: WALLET_A, payoutAmountStroops: 100_000_000n },
      ]),
    ).rejects.toThrow(RangeError);
  });

  it("produces a nonzero stable preview batch ID", () => {
    const first = localPreviewBatchId("018f0000-0000-7000-8000-000000000001");
    const second = localPreviewBatchId("018f0000-0000-7000-8000-000000000001");
    expect(first).toBe(second);
    expect(first).toBeGreaterThan(0n);
  });

  it("binds a payout proof check to the wallet, amount, and leaf", async () => {
    const batchId = localPreviewBatchId("018f0000-0000-7000-8000-000000000001");
    const entries = [
      { farmerId: "a", wallet: WALLET_A, payoutAmountStroops: 100_000_000n },
      { farmerId: "b", wallet: WALLET_B, payoutAmountStroops: 100_000_000n },
      { farmerId: "c", wallet: WALLET_C, payoutAmountStroops: 100_000_000n },
    ];
    const tree = await buildPayoutTree(batchId, entries);
    const entry = entries[0];
    const leaf = entry === undefined ? undefined : tree.leaves.get(entry.farmerId);
    const proof = entry === undefined ? undefined : tree.proofs.get(entry.farmerId);
    if (entry === undefined || leaf === undefined || proof === undefined) {
      throw new Error("Expected proof data for the first payout.");
    }
    const check = {
      batchId,
      wallet: entry.wallet,
      payoutAmountStroops: entry.payoutAmountStroops,
      leafHash: leaf,
      proof,
      root: tree.root,
    };
    expect(await verifyPayoutProof(check)).toBe(true);
    expect(await verifyPayoutProof({ ...check, wallet: WALLET_B })).toBe(false);
    expect(await verifyPayoutProof({ ...check, payoutAmountStroops: 200_000_000n })).toBe(false);
    expect(await verifyPayoutProof({ ...check, leafHash: tree.leaves.get("b") ?? "" })).toBe(false);
  });
});
