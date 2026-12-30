import { describe, expect, it } from "vitest";
import { isContractId, PINNED_STELLAR_VERSIONS } from "../src/config.ts";
import { networkPassphraseFor } from "../src/network.ts";

describe("Stellar network helpers", () => {
  it("returns the pinned network passphrases", () => {
    expect(networkPassphraseFor("testnet")).toBe("Test SDF Network ; September 2015");
    expect(networkPassphraseFor("mainnet")).toBe(
      "Public Global Stellar Network ; September 2015",
    );
  });

  it("pins the hackathon tool versions", () => {
    expect(PINNED_STELLAR_VERSIONS.stellarCli).toBe("30.0.1");
    expect(PINNED_STELLAR_VERSIONS.sorobanSdk).toBe("30.0.0");
    expect(PINNED_STELLAR_VERSIONS.stellarSdk).toBe("17.4.0");
  });

  it("checks contract ID shape", () => {
    expect(isContractId("C")).toBe(false);
    expect(isContractId("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF")).toBe(false);
  });
});
