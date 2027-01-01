import { describe, expect, it } from "vitest";
import {
  submitWithChainIdempotency,
  type ChainTransactionRecord,
  type ChainTransactionStore,
} from "../src/chain/idempotency.ts";
import type { ChainSubmitInput, SubmitDeps } from "../src/chain/submit.ts";

const INPUT: ChainSubmitInput = {
  kind: "test",
  idempotencyKey: "test:1",
  unsignedXdr: "XDR",
};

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

function submitDeps(): SubmitDeps {
  return {
    server: {} as never,
    networkPassphrase: "Test SDF Network ; September 2015",
    recordHash: async () => {},
  };
}

describe("submitWithChainIdempotency", () => {
  it("submits once and skips a confirmed key", async () => {
    const store = memoryStore();
    let sends = 0;
    const submitTx = async (_input: ChainSubmitInput, deps: SubmitDeps) => {
      sends += 1;
      await deps.recordHash("a".repeat(64));
      return { hash: "a".repeat(64), ledger: 5 };
    };

    const first = await submitWithChainIdempotency(INPUT, submitDeps(), store, {
      entityId: "entity-1",
      submitTx,
    });
    expect(first).toStrictEqual({
      skipped: false,
      txHash: "a".repeat(64),
      ledger: 5,
    });
    expect(store.rows[0]).toMatchObject({
      status: "confirmed",
      txHash: "a".repeat(64),
      entityId: "entity-1",
    });

    const second = await submitWithChainIdempotency(INPUT, submitDeps(), store, {
      submitTx,
    });
    expect(second).toStrictEqual({
      skipped: true,
      txHash: "a".repeat(64),
      status: "confirmed",
    });
    expect(sends).toBe(1);
  });

  it("retries a failed key after a rejected send", async () => {
    const store = memoryStore();
    let sends = 0;
    const submitTx = async (_input: ChainSubmitInput, deps: SubmitDeps) => {
      sends += 1;
      if (sends === 1) {
        throw new Error("rpc rejected");
      }
      await deps.recordHash("b".repeat(64));
      return { hash: "b".repeat(64), ledger: 6 };
    };

    await expect(
      submitWithChainIdempotency(INPUT, submitDeps(), store, { submitTx }),
    ).rejects.toThrow("rpc rejected");
    expect(store.rows[0]?.status).toBe("failed");

    const retry = await submitWithChainIdempotency(INPUT, submitDeps(), store, {
      submitTx,
    });
    expect(retry).toStrictEqual({
      skipped: false,
      txHash: "b".repeat(64),
      ledger: 6,
    });
    expect(sends).toBe(2);
  });

  it("does not resend after a timeout once the hash is recorded", async () => {
    const store = memoryStore();
    let sends = 0;
    const submitTx = async (_input: ChainSubmitInput, deps: SubmitDeps) => {
      sends += 1;
      await deps.recordHash("c".repeat(64));
      throw new Error("confirmation timeout");
    };

    await expect(
      submitWithChainIdempotency(INPUT, submitDeps(), store, { submitTx }),
    ).rejects.toThrow("confirmation timeout");
    expect(store.rows[0]).toMatchObject({
      status: "submitted",
      txHash: "c".repeat(64),
    });

    const retry = await submitWithChainIdempotency(INPUT, submitDeps(), store, {
      submitTx,
    });
    expect(retry).toStrictEqual({
      skipped: true,
      txHash: "c".repeat(64),
      status: "submitted",
    });
    expect(sends).toBe(1);
  });
});
