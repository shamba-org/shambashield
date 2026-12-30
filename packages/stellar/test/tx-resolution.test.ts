import { describe, expect, it } from "vitest";
import { Networks } from "@stellar/stellar-sdk";
import type { StellarConfig } from "../src/config.ts";
import { readAddress, readBool, readBytes32, readU64, readVec } from "../src/scval.ts";
import { buildClaimTx } from "../src/tx/claim.ts";
import { buildFinalizeTx } from "../src/tx/finalize.ts";
import { buildResolveTx } from "../src/tx/resolve.ts";
import {
  decodeInvoke,
  fakeTxServer,
  fixedContract,
  LEAF_HASH,
  randomAccount,
} from "./xdr-fixtures.ts";

const POOL = fixedContract(7);
const PASSPHRASE = Networks.TESTNET;

function testConfig(): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://example.invalid",
    networkPassphrase: PASSPHRASE,
    coverPoolContractId: POOL.strkey,
    usdcSacAddress: fixedContract(8).strkey,
  };
}

describe("buildFinalizeTx", () => {
  it("encodes finalize_batch args", async () => {
    const keeper = randomAccount();
    const envelope = await buildFinalizeTx(
      { batchId: 7n, sourcePublicKey: keeper.strkey },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.source).toBe(keeper.strkey);
    expect(decoded.contractId).toBe(POOL.strkey);
    expect(decoded.functionName).toBe("finalize_batch");
    expect(decoded.args).toHaveLength(1);
    expect(readU64(decoded.args[0]!, "batchId")).toBe(7n);
  });
});

describe("buildResolveTx", () => {
  it("encodes resolve_batch args", async () => {
    const admin = randomAccount();
    const evidenceHash = "66".repeat(32);
    const envelope = await buildResolveTx(
      { batchId: 7n, triggered: true, evidenceHash, sourcePublicKey: admin.strkey },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.functionName).toBe("resolve_batch");
    expect(decoded.args).toHaveLength(3);
    const [batchId, triggered, evidence] = decoded.args;
    expect(readU64(batchId!, "batchId")).toBe(7n);
    expect(readBool(triggered!, "triggered")).toBe(true);
    expect(readBytes32(evidence!, "evidence")).toBe(evidenceHash);
  });

  it("rejects a malformed evidence hash", async () => {
    const admin = randomAccount();
    await expect(
      buildResolveTx(
        { batchId: 1n, triggered: false, evidenceHash: "zz", sourcePublicKey: admin.strkey },
        testConfig(),
      ),
    ).rejects.toThrow(RangeError);
  });
});

describe("buildClaimTx", () => {
  it("encodes claim args with a proof vec", async () => {
    const keeper = randomAccount();
    const wallet = randomAccount();
    const proof = [LEAF_HASH, "88".repeat(32)];
    const envelope = await buildClaimTx(
      { batchId: 7n, wallet: wallet.strkey, proof, sourcePublicKey: keeper.strkey },
      testConfig(),
      fakeTxServer(),
    );
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(decoded.functionName).toBe("claim");
    expect(decoded.args).toHaveLength(3);
    const [batchId, who, proofArg] = decoded.args;
    expect(readU64(batchId!, "batchId")).toBe(7n);
    expect(readAddress(who!, "wallet")).toBe(wallet.strkey);
    const proofVec = readVec(proofArg!, "proof");
    expect(proofVec).toHaveLength(2);
    expect(readBytes32(proofVec[0]!, "proof[0]")).toBe(LEAF_HASH);
  });

  it("accepts an empty proof and rejects an oversized one", async () => {
    const keeper = randomAccount();
    const wallet = randomAccount();
    const base = {
      batchId: 1n,
      wallet: wallet.strkey,
      sourcePublicKey: keeper.strkey,
    };
    const envelope = await buildClaimTx({ ...base, proof: [] }, testConfig(), fakeTxServer());
    const decoded = decodeInvoke(envelope, PASSPHRASE);
    expect(readVec(decoded.args[2]!, "proof")).toHaveLength(0);

    const oversized = Array.from({ length: 33 }, () => LEAF_HASH);
    await expect(buildClaimTx({ ...base, proof: oversized }, testConfig())).rejects.toThrow(
      RangeError,
    );
    await expect(
      buildClaimTx({ ...base, proof: ["zz"] }, testConfig()),
    ).rejects.toThrow(RangeError);
  });
});
