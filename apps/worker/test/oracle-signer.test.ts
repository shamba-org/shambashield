import { createPublicKey, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  requestOracleSignatures,
  type SignatureRequest,
} from "../src/oracle/signer-client.ts";

const PAYLOAD = "ab".repeat(32);
const VECTORS = [
  {
    seed: "01".repeat(32),
    pubkey: "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
    sig: "b5cb8d5f58cd3aea4e44d1ebbebb386bda26e5a3996fc0f13193c84ec689d1fd61c59e7056d6b3a1e789fff8eb95202b8323de5c32e61487f41119cece42ec01",
  },
  {
    seed: "02".repeat(32),
    pubkey: "8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
    sig: "bc662bdf87e6a1895bce0d0a82dfd4d4164967c7f8871cdf1524af31930e58643f86ed51dbace6c733317096d2456694eaa000016f87b853cb47c34bb3d02401",
  },
  {
    seed: "03".repeat(32),
    pubkey: "ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1",
    sig: "5a8f92360ad287f8155cdbb754c771e57e4bdbf984cc5894603b638af905411857bf54c7d573a99f8afa3eaa95ede705c3d5778824dbe70031c869b769385002",
  },
];

function request(): SignatureRequest {
  return {
    payloadHash: PAYLOAD,
    contractId: "CAAQEAYEAUDAOCAJBIFQYDIOB4IBCEQTCQKRMFYYDENBWHA5DYPSBFLM",
    batchId: "7",
    rainfallMmX100: 12345,
    dataHash: "cd".repeat(32),
    observedAt: "1760000050",
  };
}

function localDeps() {
  return {
    network: "testnet" as const,
    endpoints: VECTORS.map((vector, index) => ({ url: `local:signer-${index}`, signer: vector.pubkey })),
    localKeys: new Map(VECTORS.map((vector) => [vector.pubkey, vector.seed] as const)),
  };
}

function fakeFetch(handler: (url: string, body: unknown) => unknown): typeof fetch {
  return (async (url: unknown, init: unknown) => {
    const parsed = JSON.parse((init as { body: string }).body) as unknown;
    const result = handler(String(url), parsed);
    if (result instanceof Error) {
      throw result;
    }
    if (typeof result === "number") {
      return { ok: false, status: result, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => result };
  }) as unknown as typeof fetch;
}

describe("requestOracleSignatures", () => {
  it("signs locally with fixed testnet vectors", async () => {
    const collected = await requestOracleSignatures(request(), localDeps());
    expect(collected).toHaveLength(2);
    expect(collected[0]).toStrictEqual({ signer: VECTORS[0]!.pubkey, signature: VECTORS[0]!.sig });
    expect(collected[1]).toStrictEqual({ signer: VECTORS[1]!.pubkey, signature: VECTORS[1]!.sig });
  });

  it("produces verifiable ed25519 signatures", () => {
    for (const vector of VECTORS) {
      const spki = Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        Buffer.from(vector.pubkey, "hex"),
      ]);
      const publicKey = createPublicKey({ key: spki, format: "der", type: "spki" });
      expect(verify(null, Buffer.from(PAYLOAD, "hex"), publicKey, Buffer.from(vector.sig, "hex"))).toBe(
        true,
      );
    }
  });

  it("skips a local endpoint whose key mismatches", async () => {
    const deps = localDeps();
    deps.localKeys.set(VECTORS[0]!.pubkey, VECTORS[1]!.seed);
    const collected = await requestOracleSignatures(request(), deps);
    expect(collected.map((entry) => entry.signer)).toStrictEqual([
      VECTORS[1]!.pubkey,
      VECTORS[2]!.pubkey,
    ]);
  });

  it("collects from HTTP signers and posts the request", async () => {
    const seen: Array<{ url: string; body: unknown }> = [];
    const fetchFn = fakeFetch((url, body) => {
      seen.push({ url, body });
      const index = Number(url.slice(-1));
      return { signer: VECTORS[index]!.pubkey, signature: VECTORS[index]!.sig };
    });
    const collected = await requestOracleSignatures(request(), {
      network: "testnet",
      endpoints: [0, 1, 2].map((index) => ({
        url: `https://signer-${index}.test/sign-${index}`,
        signer: VECTORS[index]!.pubkey,
      })),
      fetchFn,
    });
    expect(collected).toHaveLength(2);
    expect(seen).toHaveLength(2);
    expect(seen[0]!.body).toMatchObject({ payloadHash: PAYLOAD, batchId: "7" });
  });

  it("rejects a response naming the wrong signer", async () => {
    const fetchFn = fakeFetch(() => ({ signer: VECTORS[1]!.pubkey, signature: VECTORS[1]!.sig }));
    await expect(
      requestOracleSignatures(request(), {
        network: "testnet",
        endpoints: [0, 1, 2].map((index) => ({
          url: `https://signer-${index}.test/sign`,
          signer: VECTORS[index]!.pubkey,
        })),
        fetchFn,
      }),
    ).rejects.toMatchObject({ name: "SignerError", code: "INSUFFICIENT_SIGNATURES" });
  });

  it("tolerates one failing endpoint but not two", async () => {
    const flaky = fakeFetch((url) => {
      if (String(url).includes("signer-0")) {
        return 500;
      }
      const index = Number(String(url).slice(-1));
      return { signer: VECTORS[index]!.pubkey, signature: VECTORS[index]!.sig };
    });
    const endpoints = [0, 1, 2].map((index) => ({
      url: `https://signer-${index}.test/s${index}`,
      signer: VECTORS[index]!.pubkey,
    }));
    const collected = await requestOracleSignatures(request(), {
      network: "testnet",
      endpoints,
      fetchFn: flaky,
    });
    expect(collected).toHaveLength(2);

    const broken = fakeFetch(() => 500);
    await expect(
      requestOracleSignatures(request(), { network: "testnet", endpoints, fetchFn: broken }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_SIGNATURES" });
  });

  it("validates configuration upfront", async () => {
    const one = [{ url: "local:a", signer: VECTORS[0]!.pubkey }];
    await expect(requestOracleSignatures(request(), { network: "testnet", endpoints: one }))
      .rejects.toMatchObject({ code: "BAD_CONFIG" });
    const dupes = [0, 1, 2].map((index) => ({ url: `local:s${index}`, signer: VECTORS[0]!.pubkey }));
    await expect(requestOracleSignatures(request(), { network: "testnet", endpoints: dupes }))
      .rejects.toMatchObject({ code: "BAD_CONFIG" });
    await expect(requestOracleSignatures(request(), { ...localDeps(), network: "mainnet" }))
      .rejects.toMatchObject({ code: "BAD_CONFIG" });
    await expect(
      requestOracleSignatures({ ...request(), payloadHash: "zz" }, localDeps()),
    ).rejects.toThrow(RangeError);
  });
});
