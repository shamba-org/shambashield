#!/usr/bin/env tsx
/**
 * Generate fixed Merkle test vectors for Rust and TypeScript tests.
 *
 * Output file: tests/fixtures/merkle-vectors.json
 * Do not edit the fixture by hand. Change this script and run it again.
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  buildMerkleTree,
  hashLeaf,
  uuidToLeafBytes,
  verifyMerkleProof,
} from "../packages/shared/src/merkle.ts";

interface WalletFixture {
  wallet: string;
  walletBytesHex: string;
}

// Public keys derived from fixed test seeds. These are test-only addresses.
const WALLET_A: WalletFixture = {
  wallet: "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR",
  walletBytesHex: "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
};
const WALLET_B: WalletFixture = {
  wallet: "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U",
  walletBytesHex: "8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
};
const WALLET_C: WalletFixture = {
  wallet: "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG",
  walletBytesHex: "ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1",
};

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    throw new RangeError(`wallet bytes must be 64 lowercase hex characters: ${hex}`);
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

interface VectorCase {
  name: string;
  batchUuid: string;
  payoutAmountStroops: bigint;
  wallets: readonly WalletFixture[];
}

const CASES: readonly VectorCase[] = [
  {
    name: "single_leaf",
    batchUuid: "77777777-7777-4777-8777-777777777777",
    payoutAmountStroops: 100_000_000n,
    wallets: [WALLET_A],
  },
  {
    name: "single_leaf_large_payout",
    batchUuid: "12345678-9abc-4def-8123-456789abcdef",
    payoutAmountStroops: 123_456_789_012_345_678n,
    wallets: [WALLET_B],
  },
  {
    name: "three_leaves_duplicate_last",
    batchUuid: "11111111-1111-4111-8111-111111111111",
    payoutAmountStroops: 250_000_000n,
    wallets: [WALLET_A, WALLET_B, WALLET_C],
  },
];

async function main(): Promise<void> {
  const vectors = [];
  for (const testCase of CASES) {
    const tree = await buildMerkleTree(
      testCase.wallets.map((wallet) => ({
        batchUuid: uuidToLeafBytes(testCase.batchUuid),
        walletBytes: hexToBytes(wallet.walletBytesHex),
        payoutAmountStroops: testCase.payoutAmountStroops,
      })),
    );

    for (let i = 0; i < testCase.wallets.length; i += 1) {
      const valid = await verifyMerkleProof({
        leaf: tree.leaves[i],
        proof: tree.proofs[i],
        root: tree.root,
      });
      if (!valid) {
        throw new Error(`generated proof does not verify: ${testCase.name}[${i}]`);
      }
      const expectedLeaf = await hashLeaf({
        batchUuid: uuidToLeafBytes(testCase.batchUuid),
        walletBytes: hexToBytes(testCase.wallets[i].walletBytesHex),
        payoutAmountStroops: testCase.payoutAmountStroops,
      });
      if (tree.leaves[i] !== expectedLeaf) {
        throw new Error(`leaf mismatch: ${testCase.name}[${i}]`);
      }
    }

    vectors.push({
      name: testCase.name,
      batch_uuid: testCase.batchUuid,
      payout_amount_stroops: testCase.payoutAmountStroops.toString(),
      merkle_root: tree.root,
      leaves: testCase.wallets.map((wallet, index) => ({
        wallet: wallet.wallet,
        wallet_bytes_hex: wallet.walletBytesHex,
        leaf_hash: tree.leaves[index],
        proof: tree.proofs[index],
      })),
    });
  }

  const fixture = {
    schema_version: 2,
    status: "generated",
    generated_by: "scripts/generate-test-vectors.ts",
    leaf_domain: "SHAMBA_LEAF_V1",
    leaf_prefix: "00",
    node_prefix: "01",
    odd_node_rule: "duplicate_last",
    note: "Fixed shared vectors. TypeScript and Rust tests must both verify these exact values. Do not edit by hand.",
    vectors,
  };

  const outputUrl = new URL("../tests/fixtures/merkle-vectors.json", import.meta.url);
  await writeFile(outputUrl, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
  console.log(`Wrote ${vectors.length} vectors to ${fileURLToPath(outputUrl)}`);
}

await main();
