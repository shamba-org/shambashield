import { describe, expect, it } from "vitest";
import fixtureJson from "../../../tests/fixtures/merkle-vectors.json";
import {
  buildMerkleTree,
  computeMerkleRoot,
  hashLeaf,
  hashNode,
  verifyMerkleProof,
  type Hex32,
} from "../src/merkle.ts";

const walletA = new Uint8Array(32).fill(1);
const walletB = new Uint8Array(32).fill(2);
const walletC = new Uint8Array(32).fill(3);
const payout = 100_000_000n;

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

interface VectorFixture {
  schema_version: number;
  status: string;
  leaf_domain: string;
  odd_node_rule: string;
  vectors: {
    name: string;
    batch_id: string;
    payout_amount_stroops: string;
    merkle_root: Hex32;
    leaves: {
      wallet: string;
      wallet_bytes_hex: string;
      leaf_hash: Hex32;
      proof: Hex32[];
    }[];
  }[];
}

const fixture = fixtureJson as VectorFixture;

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new RangeError(`missing item at index ${index}`);
  }
  return item;
}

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

  it("builds a single-leaf tree with an empty proof", async () => {
    const tree = await buildMerkleTree([
      { batchId: 9n, walletBytes: walletA, payoutAmountStroops: payout },
    ]);

    expect(tree.root).toBe(at(tree.leaves, 0));
    expect(tree.proofs).toEqual([[]]);
  });

  it("duplicates the last node when a level has an odd count", async () => {
    const leaves = [
      await hashLeaf({ batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout }),
      await hashLeaf({ batchId: 1n, walletBytes: walletB, payoutAmountStroops: payout }),
      await hashLeaf({ batchId: 1n, walletBytes: walletC, payoutAmountStroops: payout }),
    ];
    const nodeAB = await hashNode(at(leaves, 0), at(leaves, 1));
    const nodeCC = await hashNode(at(leaves, 2), at(leaves, 2));
    const expectedRoot = await hashNode(nodeAB, nodeCC);

    const tree = await buildMerkleTree([
      { batchId: 1n, walletBytes: walletA, payoutAmountStroops: payout },
      { batchId: 1n, walletBytes: walletB, payoutAmountStroops: payout },
      { batchId: 1n, walletBytes: walletC, payoutAmountStroops: payout },
    ]);

    expect(tree.root).toBe(expectedRoot);
    expect(at(tree.proofs, 2)).toEqual([at(leaves, 2), nodeAB]);
    for (let i = 0; i < leaves.length; i += 1) {
      expect(
        await verifyMerkleProof({ leaf: at(leaves, i), proof: at(tree.proofs, i), root: tree.root }),
      ).toBe(true);
    }
  });

  it("rejects an empty tree", async () => {
    await expect(buildMerkleTree([])).rejects.toThrow(RangeError);
  });

  it("matches the fixed shared Merkle vectors", async () => {
    expect(fixture.schema_version).toBe(1);
    expect(fixture.status).toBe("generated");
    expect(fixture.leaf_domain).toBe("SHAMBA_LEAF_V1");
    expect(fixture.odd_node_rule).toBe("duplicate_last");
    expect(fixture.vectors.length).toBeGreaterThanOrEqual(3);

    for (const vector of fixture.vectors) {
      const batchId = BigInt(vector.batch_id);
      const payoutAmountStroops = BigInt(vector.payout_amount_stroops);
      const inputs = vector.leaves.map((leaf) => ({
        batchId,
        walletBytes: hexToBytes(leaf.wallet_bytes_hex),
        payoutAmountStroops,
      }));
      const tree = await buildMerkleTree(inputs);

      expect(tree.root).toBe(vector.merkle_root);
      expect(tree.leaves).toEqual(vector.leaves.map((leaf) => leaf.leaf_hash));
      expect(tree.proofs).toEqual(vector.leaves.map((leaf) => leaf.proof));

      for (let i = 0; i < vector.leaves.length; i += 1) {
        const leaf = at(vector.leaves, i);
        expect(tree.leaves[i]).toBe(
          await hashLeaf({
            batchId,
            walletBytes: hexToBytes(leaf.wallet_bytes_hex),
            payoutAmountStroops,
          }),
        );
        expect(
          await verifyMerkleProof({
            leaf: leaf.leaf_hash,
            proof: leaf.proof,
            root: vector.merkle_root,
          }),
        ).toBe(true);
      }
    }
  });
});
