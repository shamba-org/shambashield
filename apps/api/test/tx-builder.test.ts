import { describe, expect, it } from "vitest";
import type { StellarConfig, TxServer } from "@shambashield/stellar";
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { ApiProblem } from "../src/lib/http.ts";
import { prepareUnsignedXdr, submitSignedXdr } from "../src/services/tx-builder.ts";

const PASSPHRASE = "Test SDF Network ; September 2015";
const CONTRACT_ID = Address.contract(new Uint8Array(32).fill(9)).toString();
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

function config(overrides: Partial<StellarConfig> = {}): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: PASSPHRASE,
    coverPoolContractId: CONTRACT_ID,
    usdcSacAddress: null,
    ...overrides,
  };
}

function fakeTxServer(): TxServer {
  return {
    getAccount: async (accountId: string) => new Account(accountId, "42"),
    prepareTransaction: async (tx: Transaction) => tx,
  };
}

function signedPaymentXdr(): string {
  const source = Keypair.random();
  const account = new Account(source.publicKey(), "7");
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(Operation.payment({ destination: WALLET, asset: Asset.native(), amount: "1" }))
    .setTimeout(60)
    .build();
  tx.sign(source);
  return tx.toXDR();
}

function unsignedPaymentXdr(): string {
  const source = Keypair.random();
  const account = new Account(source.publicKey(), "7");
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(Operation.payment({ destination: WALLET, asset: Asset.native(), amount: "1" }))
    .setTimeout(60)
    .build()
    .toXDR();
}

describe("prepareUnsignedXdr", () => {
  it("prepares a create_batch envelope through the builder", async () => {
    const prepared = await prepareUnsignedXdr(
      {
        action: "create_batch",
        input: {
          orgRef: "11".repeat(32),
          gridRef: "22".repeat(32),
          challenger: WALLET,
          batchUuid: "0b".repeat(32),
          seasonStartTs: 1_700_000_000n,
          seasonEndTs: 1_750_000_000n,
          evaluationTs: 1_760_000_000n,
          thresholdMmX100: 25_000,
          payoutAmountStroops: 25_0000000n,
          enrollmentCount: 5,
          merkleRoot: "33".repeat(32),
          premiumStroops: 0n,
          sourcePublicKey: WALLET,
        },
      },
      config(),
      fakeTxServer(),
    );

    expect(prepared.functionName).toBe("create_batch");
    expect(prepared.network).toBe("testnet");
    expect(typeof prepared.unsignedXdr).toBe("string");
    expect(prepared.unsignedXdr.length).toBeGreaterThan(100);
  });

  it("prepares challenge, resolve, and claim envelopes", async () => {
    const server = fakeTxServer();
    const cfg = config();

    const challenge = await prepareUnsignedXdr(
      {
        action: "challenge_observation",
        input: { batchId: 7n, challenger: WALLET, reasonHash: "55".repeat(32), sourcePublicKey: WALLET },
      },
      cfg,
      server,
    );
    expect(challenge.functionName).toBe("challenge_observation");

    const resolve = await prepareUnsignedXdr(
      {
        action: "resolve_batch",
        input: { batchId: 7n, triggered: true, evidenceHash: "66".repeat(32), sourcePublicKey: WALLET },
      },
      cfg,
      server,
    );
    expect(resolve.functionName).toBe("resolve_batch");

    const claim = await prepareUnsignedXdr(
      {
        action: "claim",
        input: { batchId: 7n, wallet: WALLET, proof: ["88".repeat(32)], sourcePublicKey: WALLET },
      },
      cfg,
      server,
    );
    expect(claim.functionName).toBe("claim");
  });

  it("fails with 503 when the contract is not configured", async () => {
    const error = await prepareUnsignedXdr(
      {
        action: "claim",
        input: { batchId: 7n, wallet: WALLET, proof: [], sourcePublicKey: WALLET },
      },
      config({ coverPoolContractId: null }),
      fakeTxServer(),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).statusCode).toBe(503);
    expect((error as ApiProblem).code).toBe("CHAIN_NOT_CONFIGURED");
  });

  it("maps builder input errors to 400", async () => {
    const error = await prepareUnsignedXdr(
      {
        action: "claim",
        input: { batchId: 7n, wallet: "not-an-address", proof: [], sourcePublicKey: WALLET },
      },
      config(),
      fakeTxServer(),
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).statusCode).toBe(400);
    expect((error as ApiProblem).code).toBe("INVALID_TX_INPUT");
  });

  it("maps simulation failures to 409", async () => {
    const server: TxServer = {
      ...fakeTxServer(),
      prepareTransaction: async () => {
        throw new Error("simulation rejected");
      },
    };
    const error = await prepareUnsignedXdr(
      {
        action: "claim",
        input: { batchId: 7n, wallet: WALLET, proof: [], sourcePublicKey: WALLET },
      },
      config(),
      server,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).statusCode).toBe(409);
    expect((error as ApiProblem).code).toBe("SIMULATION_FAILED");
  });
});

describe("submitSignedXdr", () => {
  it("submits a signed envelope and returns the confirmation", async () => {
    const server = {
      sendTransaction: async () => ({ status: "PENDING", hash: "e".repeat(64) }) as never,
      getTransaction: async () => ({ status: "SUCCESS", ledger: 99 }) as never,
    };

    const result = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
    });

    expect(result).toStrictEqual({ hash: "e".repeat(64), ledger: 99 });
  });

  it("rejects unsigned envelopes without touching the network", async () => {
    let sends = 0;
    const server = {
      sendTransaction: async () => {
        sends += 1;
        return { status: "PENDING", hash: "e".repeat(64) } as never;
      },
      getTransaction: async () => ({ status: "SUCCESS", ledger: 99 }) as never,
    };

    const error = await submitSignedXdr(unsignedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).code).toBe("UNSIGNED_TRANSACTION");
    expect(sends).toBe(0);
  });

  it("rejects malformed envelopes with 400", async () => {
    const server = {
      sendTransaction: async () => ({ status: "PENDING", hash: "e".repeat(64) }) as never,
      getTransaction: async () => ({ status: "SUCCESS", ledger: 99 }) as never,
    };

    const error = await submitSignedXdr("not-xdr", {
      server,
      networkPassphrase: PASSPHRASE,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).statusCode).toBe(400);
    expect((error as ApiProblem).code).toBe("INVALID_XDR");
  });

  it("maps failed transactions to 409", async () => {
    const server = {
      sendTransaction: async () => ({ status: "PENDING", hash: "e".repeat(64) }) as never,
      getTransaction: async () => ({ status: "FAILED", ledger: 99 }) as never,
    };

    const error = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).code).toBe("TRANSACTION_FAILED");
  });

  it("times out instead of polling forever", async () => {
    const server = {
      sendTransaction: async () => ({ status: "PENDING", hash: "e".repeat(64) }) as never,
      getTransaction: async () => ({ status: "NOT_FOUND" }) as never,
    };

    const error = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      confirmTimeoutMs: 5,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).code).toBe("CONFIRM_TIMEOUT");
  });
});
