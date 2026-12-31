import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseWorkerEnv } from "../src/env.ts";
import { buildWorkerSettings } from "../src/handlers.ts";

const BASE_ENV = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://unused:unused@127.0.0.1:5432/unused",
  STELLAR_NETWORK: "testnet",
} as const;

function envWith(overrides: Record<string, string> = {}) {
  return parseWorkerEnv({ ...BASE_ENV, ...overrides });
}

describe("worker configuration guards", () => {
  it("accepts blank optional values and fills defaults", () => {
    const settings = buildWorkerSettings(
      envWith({
        HORIZON_URL: "",
        COVER_POOL_CONTRACT_ID: "",
        USDC_SAC_ADDRESS: "",
        KEEPER_SECRET: "",
        KEEPER_ADDRESS: "",
      }),
    );
    expect(settings.horizonUrl).toBe("https://horizon-testnet.stellar.org");
    expect(settings.stellar.coverPoolContractId).toBeNull();
    expect(settings.stellar.usdcSacAddress).toBeNull();
    expect(settings.keeper).toBeNull();
    expect(settings.keeperAddress).toBeNull();
    expect(settings.signerEndpoints).toBeNull();
  });

  it("rejects invalid URLs at env parse time", () => {
    expect(() => envWith({ HORIZON_URL: "not-a-url" })).toThrow();
    expect(() => envWith({ ORACLE_SIGNER_1_URL: "not-a-url" })).toThrow();
  });

  it("rejects partial oracle signer pairs and duplicate keys", () => {
    expect(() => buildWorkerSettings(envWith({ ORACLE_SIGNER_1_URL: "https://signer.test" })))
      .toThrow(/all three oracle signer/i);
    const key = "aa".repeat(32);
    expect(() =>
      buildWorkerSettings(
        envWith({
          ORACLE_SIGNER_1_URL: "https://signer-1.test",
          ORACLE_SIGNER_1_KEY: key,
          ORACLE_SIGNER_2_URL: "https://signer-2.test",
          ORACLE_SIGNER_2_KEY: key,
          ORACLE_SIGNER_3_URL: "https://signer-3.test",
          ORACLE_SIGNER_3_KEY: "bb".repeat(32),
        }),
      ),
    ).toThrow(/distinct/i);
  });

  it("rejects the Mainnet passphrase and invalid contract addresses", () => {
    expect(() =>
      buildWorkerSettings(envWith({ STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC })),
    ).toThrow(/Mainnet network passphrase/i);
    expect(() => buildWorkerSettings(envWith({ COVER_POOL_CONTRACT_ID: "not-a-contract" })))
      .toThrow(/COVER_POOL_CONTRACT_ID is not a valid contract address/i);
    expect(() => buildWorkerSettings(envWith({ USDC_SAC_ADDRESS: "not-a-contract" })))
      .toThrow(/USDC_SAC_ADDRESS is not a valid contract address/i);
  });
});
