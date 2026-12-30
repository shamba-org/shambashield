import { describe, expect, it } from "vitest";
import {
  computeMerkleRoot,
  hashLeaf,
  hashNode,
  verifyMerkleProof,
} from "../src/merkle.ts";

const walletA = new Uint8Array(32).fill(1);
const walletB = new Uint8Array(32).fill(2);
const walletC = new Uint8Array(32).fill(3);
const payout = 100_000_000n;

describe("Merkle helpers", () => {
  it("hashes leaves with the batch id and payout in the preimage", async () => {
    const leafA = await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout });
    const leafOtherBatch = await hashLeaf({ batchId: 2n, walletBytes: walletA, payoutAmountStroops: payout });
    const leafOtherPayout = await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout + 1n });

    expect(leafA).toMatch(/^[0-9a-f]{64}$/);
    expect(leafA).not.toBe(leafOtherBatch);
    expect(leafA).not.toBe(leafOtherPayout);
  });

  it("sorts node pairs so proof order does not depend on direction", async () => {
    const leafA = await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout });
    const leafB = await hashLeaf({ batchId: 1n, walletBytes: walletB, payoutAmountStroops: payout });

    expect(await hashNode(leafA, leafB)).toBe(await hashNode(leafB, leafA));
  });

  it("verifies a valid proof and rejects a wrong leaf", async () => {
    const leafA = await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout });
    const leafB = await hashLeaf({ batchId: 1n, walletBytes: walletB, payoutAmountStroops: payout });
    const leafC = await hashLeaf({ batchId: 1n, walletBytes: walletC, payoutAmountStroops: payout + 1n });
    const sibling = await hashNode(leafB, leafC);
    const root = await hashNode(leafA, sibling);

    expect(await verifyMerkleProof({ leaf: leafA, proof: [sibling], root })).toBe(true);
    expect(await verifyMerkleProof({ leaf: leafB, proof: [sibling], root })).toBe(false);
  });

  it("rejects proofs longer than the maximum depth", async () => {
    const leaf = await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout });
    const proof = Array.from({ length: 33 }, () => leaf);
    await expect(computeMerkleRoot(leaf, proof)).rejects.toThrow(RangeError);
  });
});
