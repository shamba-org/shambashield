import { describe, expect, it } from "vitest";
import { Keypair, type rpc } from "@stellar/stellar-sdk";
import { submitWithRecord } from "../src/chain/submit.ts";

/** Throwaway test key. Never funded; used only to exercise signing. */
const TEST_SECRET = "SAYG3KS57F7UWZYKJZUPISH5MIHL57DTXKYPZCWGXVVMNQLAHLV4N2Q4";
const UNSIGNED_XDR =
  "AAAAAgAAAADqERd+HwNMGLMuL9pERqfcoiUYrAvkVD7ji2K7PRHYhgAAAGQAAAAAAAAAZQAAAAEAAAAAAAAAAAAAAABrNTU4AAAAAAAAAAEAAAAAAAAAGAAAAAAAAAABBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAOZmluYWxpemVfYmF0Y2gAAAAAAAEAAAAFAAAAAAAAAAcAAAAAAAAAAAAAAAA=";
const PASSPHRASE = "Test SDF Network ; September 2015";
const HASH = "a".repeat(64);
const FAST = { pollIntervalMs: 1, confirmTimeoutMs: 30, submitRetries: 2 };

type SubmitServer = Pick<rpc.Server, "sendTransaction" | "getTransaction">;

function okSend(hash: string): rpc.Api.SendTransactionResponse {
  return { status: "PENDING", hash, latestLedger: 1, latestLedgerCloseTime: 1 };
}

function okPoll(hash: string): rpc.Api.GetTransactionResponse {
  return {
    status: "SUCCESS",
    txHash: hash,
    latestLedger: 1,
    latestLedgerCloseTime: 1,
    oldestLedger: 1,
    oldestLedgerCloseTime: 1,
    ledger: 5,
    createdAt: 1,
    applicationOrder: 1,
    feeBump: false,
  } as rpc.Api.GetTransactionResponse;
}

function failedPoll(hash: string): rpc.Api.GetTransactionResponse {
  return { ...okPoll(hash), status: "FAILED" } as rpc.Api.GetTransactionResponse;
}

function missingPoll(hash: string): rpc.Api.GetTransactionResponse {
  return {
    status: "NOT_FOUND",
    txHash: hash,
    latestLedger: 1,
    latestLedgerCloseTime: 1,
    oldestLedger: 1,
    oldestLedgerCloseTime: 1,
  } as rpc.Api.GetTransactionResponse;
}

function input() {
  return { kind: "test", idempotencyKey: "test:1", unsignedXdr: UNSIGNED_XDR };
}

describe("submitWithRecord", () => {
  it("signs, submits, records before polling, and confirms", async () => {
    const events: string[] = [];
    let polls = 0;
    const server: SubmitServer = {
      sendTransaction: async () => okSend(HASH),
      getTransaction: async () => {
        events.push("poll");
        polls += 1;
        return polls === 1 ? missingPoll(HASH) : okPoll(HASH);
      },
    };
    const result = await submitWithRecord(input(), {
      server,
      networkPassphrase: PASSPHRASE,
      keypair: Keypair.fromSecret(TEST_SECRET),
      recordHash: async (hash: string) => {
        events.push(`record:${hash}`);
      },
      ...FAST,
    });
    expect(result).toStrictEqual({ hash: HASH, ledger: 5 });
    expect(events[0]).toBe(`record:${HASH}`);
  });

  it("accepts DUPLICATE and retries TRY_AGAIN_LATER", async () => {
    const duplicate: SubmitServer = {
      sendTransaction: async () => ({ ...okSend(HASH), status: "DUPLICATE" }),
      getTransaction: async () => okPoll(HASH),
    };
    await expect(
      submitWithRecord(input(), {
        server: duplicate,
        networkPassphrase: PASSPHRASE,
        recordHash: async () => {},
        ...FAST,
      }),
    ).resolves.toMatchObject({ hash: HASH });

    let sends = 0;
    const flaky: SubmitServer = {
      sendTransaction: async () => {
        sends += 1;
        return sends < 3 ? { ...okSend(HASH), status: "TRY_AGAIN_LATER" } : okSend(HASH);
      },
      getTransaction: async () => okPoll(HASH),
    };
    await submitWithRecord(input(), {
      server: flaky,
      networkPassphrase: PASSPHRASE,
      recordHash: async () => {},
      ...FAST,
    });
    expect(sends).toBe(3);
  });

  it("fails submit errors without recording", async () => {
    let recorded = 0;
    const deps = {
      networkPassphrase: PASSPHRASE,
      recordHash: async () => {
        recorded += 1;
      },
      ...FAST,
    };
    const errorStatus: SubmitServer = {
      sendTransaction: async () => ({ ...okSend(HASH), status: "ERROR" }),
      getTransaction: async () => okPoll(HASH),
    };
    await expect(submitWithRecord(input(), { ...deps, server: errorStatus })).rejects.toMatchObject(
      { name: "SubmitError", code: "SUBMIT_FAILED" },
    );
    const throwing: SubmitServer = {
      sendTransaction: async () => {
        throw new Error("down");
      },
      getTransaction: async () => okPoll(HASH),
    };
    await expect(submitWithRecord(input(), { ...deps, server: throwing })).rejects.toMatchObject({
      code: "SUBMIT_FAILED",
    });
    expect(recorded).toBe(0);
  });

  it("reports failed and timed-out confirmations", async () => {
    const failed: SubmitServer = {
      sendTransaction: async () => okSend(HASH),
      getTransaction: async () => failedPoll(HASH),
    };
    let recorded: string | null = null;
    await expect(
      submitWithRecord(input(), {
        server: failed,
        networkPassphrase: PASSPHRASE,
        recordHash: async (hash: string) => {
          recorded = hash;
        },
        ...FAST,
      }),
    ).rejects.toMatchObject({ code: "CONFIRM_FAILED" });
    expect(recorded).toBe(HASH);

    const missing: SubmitServer = {
      sendTransaction: async () => okSend(HASH),
      getTransaction: async () => missingPoll(HASH),
    };
    await expect(
      submitWithRecord(input(), {
        server: missing,
        networkPassphrase: PASSPHRASE,
        recordHash: async () => {},
        ...FAST,
      }),
    ).rejects.toMatchObject({ code: "CONFIRM_TIMEOUT" });
  });

  it("rides out transient poll errors", async () => {
    let polls = 0;
    const server: SubmitServer = {
      sendTransaction: async () => okSend(HASH),
      getTransaction: async () => {
        polls += 1;
        if (polls === 1) {
          throw new Error("blip");
        }
        return okPoll(HASH);
      },
    };
    await expect(
      submitWithRecord(input(), {
        server,
        networkPassphrase: PASSPHRASE,
        recordHash: async () => {},
        ...FAST,
      }),
    ).resolves.toMatchObject({ hash: HASH });
  });

  it("rejects invalid envelopes", async () => {
    const server: SubmitServer = {
      sendTransaction: async () => okSend(HASH),
      getTransaction: async () => okPoll(HASH),
    };
    await expect(
      submitWithRecord(
        { ...input(), unsignedXdr: "garbage" },
        { server, networkPassphrase: PASSPHRASE, recordHash: async () => {}, ...FAST },
      ),
    ).rejects.toMatchObject({ code: "INVALID_XDR" });
  });

  it("submits already-signed envelopes untouched without a keypair", async () => {
    let captured = "";
    const server: SubmitServer = {
      sendTransaction: async (transaction) => {
        captured = transaction.toXDR();
        return okSend(HASH);
      },
      getTransaction: async () => okPoll(HASH),
    };
    await submitWithRecord(input(), {
      server,
      networkPassphrase: PASSPHRASE,
      recordHash: async () => {},
      ...FAST,
    });
    expect(captured).toBe(UNSIGNED_XDR);

    await submitWithRecord(input(), {
      server,
      networkPassphrase: PASSPHRASE,
      keypair: Keypair.fromSecret(TEST_SECRET),
      recordHash: async () => {},
      ...FAST,
    });
    expect(captured).not.toBe(UNSIGNED_XDR);
  });
});
