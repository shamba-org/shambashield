import { describe, expect, it } from "vitest";
import type { ChainTransactionRecord, ChainTransactionStore } from "@shambashield/db";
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

function memoryStore(): ChainTransactionStore & { rows: ChainTransactionRecord[] } {
  const rows: ChainTransactionRecord[] = [];
  return {
    rows,
    async reserve(input) {
      const existing = rows.find((row) => row.idempotencyKey === input.idempotencyKey);
      if (!existing) {
        const row: ChainTransactionRecord = {
          id: `tx-${rows.length + 1}`,
          kind: input.kind,
          entityId: input.entityId ?? null,
          idempotencyKey: input.idempotencyKey,
          txHash: null,
          status: "pending",
        };
        rows.push(row);
        return { acquired: true, row };
      }
      if (existing.status === "failed") {
        existing.status = "pending";
        existing.txHash = null;
        return { acquired: true, row: existing };
      }
      return { acquired: false, row: existing };
    },
    async markSubmitted(id, txHash) {
      const row = rows.find((entry) => entry.id === id);
      if (row) {
        row.status = "submitted";
        row.txHash = txHash;
      }
    },
    async markConfirmed(id, txHash) {
      const row = rows.find((entry) => entry.id === id);
      if (row) {
        row.status = "confirmed";
        row.txHash = txHash;
      }
    },
    async markFailed(id) {
      const row = rows.find((entry) => entry.id === id);
      if (row && row.status !== "confirmed") {
        row.status = "failed";
      }
    },
  };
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

  it("uses a chain_transactions key to avoid a second send", async () => {
    const store = memoryStore();
    let sends = 0;
    let lookups = 0;
    const server = {
      sendTransaction: async () => {
        sends += 1;
        return { status: "PENDING", hash: "e".repeat(64) } as never;
      },
      getTransaction: async (hash: string) => {
        lookups += 1;
        expect(hash).toBe("e".repeat(64));
        return { status: "SUCCESS", ledger: 99 } as never;
      },
    };
    const idempotency = {
      store,
      kind: "batch-register",
      idempotencyKey: "batch-register:batch-1",
      entityId: "batch-1",
    };

    const first = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      idempotency,
    });
    const second = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      idempotency,
    });

    expect(first).toStrictEqual({ hash: "e".repeat(64), ledger: 99 });
    expect(second).toStrictEqual(first);
    expect(sends).toBe(1);
    expect(lookups).toBe(2);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({
      kind: "batch-register",
      entityId: "batch-1",
      status: "confirmed",
      txHash: "e".repeat(64),
    });
  });

  it("marks a rejected send failed and allows a retry", async () => {
    const store = memoryStore();
    let sends = 0;
    const server = {
      sendTransaction: async () => {
        sends += 1;
        if (sends === 1) {
          throw new Error("rpc rejected");
        }
        return { status: "PENDING", hash: "e".repeat(64) } as never;
      },
      getTransaction: async () => ({ status: "SUCCESS", ledger: 99 }) as never,
    };
    const idempotency = {
      store,
      kind: "resolve-batch",
      idempotencyKey: "resolve:batch-1",
      entityId: "batch-1",
    };

    const error = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      idempotency,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).code).toBe("SUBMIT_FAILED");
    expect(store.rows[0]?.status).toBe("failed");

    const retry = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      idempotency,
    });
    expect(retry).toStrictEqual({ hash: "e".repeat(64), ledger: 99 });
    expect(sends).toBe(2);
    expect(store.rows[0]?.status).toBe("confirmed");
  });

  it("does not resend after a timeout once the hash is recorded", async () => {
    const store = memoryStore();
    let sends = 0;
    let ready = false;
    const server = {
      sendTransaction: async () => {
        sends += 1;
        return { status: "PENDING", hash: "e".repeat(64) } as never;
      },
      getTransaction: async () => {
        if (!ready) {
          return { status: "NOT_FOUND" } as never;
        }
        return { status: "SUCCESS", ledger: 99 } as never;
      },
    };
    const idempotency = {
      store,
      kind: "challenge-observation",
      idempotencyKey: "challenge:batch-1",
      entityId: "batch-1",
    };

    const error = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      confirmTimeoutMs: 5,
      idempotency,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).code).toBe("CONFIRM_TIMEOUT");
    expect(store.rows[0]).toMatchObject({
      status: "submitted",
      txHash: "e".repeat(64),
    });
    ready = true;

    const retry = await submitSignedXdr(signedPaymentXdr(), {
      server,
      networkPassphrase: PASSPHRASE,
      pollIntervalMs: 1,
      idempotency,
    });
    expect(retry).toStrictEqual({ hash: "e".repeat(64), ledger: 99 });
    expect(sends).toBe(1);
    expect(store.rows[0]?.status).toBe("confirmed");
  });
});
