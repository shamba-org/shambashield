import { describe, expect, it } from "vitest";
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import {
  ChainSyncError,
  runChainSync,
} from "../src/jobs/chain-sync.ts";
import type { ChainCursorState } from "../src/chain/cursor.ts";
import type { ChainSyncStore } from "../src/chain/store.ts";

const CONTRACT_ID = Address.contract(new Uint8Array(32).fill(9)).toString();

function topic(name: string, version = 1): xdr.ScVal[] {
  return [
    nativeToScVal(name, { type: "symbol" }),
    nativeToScVal(version, { type: "u32" }),
  ];
}

function mapValue(entries: Record<string, xdr.ScVal>): xdr.ScVal {
  return new xdr.ScValMap(
    Object.entries(entries).map(
      ([key, val]) =>
        new xdr.ScMapEntry({ key: nativeToScVal(key, { type: "symbol" }), val }),
    ),
  );
}

function depositEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "contract",
    ledger: 100,
    ledgerClosedAt: "2026-04-02T00:00:00Z",
    contractId: CONTRACT_ID,
    id: "0000000100-0000000001",
    pagingToken: "token-1",
    inSuccessfulContractCall: true,
    topic: topic("capital_deposited"),
    value: mapValue({
      amount: nativeToScVal(1_000_0000000n, { type: "i128" }),
      free_capital: nativeToScVal(1_000_0000000n, { type: "i128" }),
    }),
    txHash: "b".repeat(64),
    ...overrides,
  };
}

function proposedEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "contract",
    ledger: 101,
    ledgerClosedAt: "2026-04-02T00:01:00Z",
    contractId: CONTRACT_ID,
    id: "0000000101-0000000001",
    pagingToken: "token-2",
    inSuccessfulContractCall: true,
    topic: topic("observation_proposed"),
    value: mapValue({
      batch_id: nativeToScVal(7n, { type: "u64" }),
      rainfall_mm_x100: nativeToScVal(12_345, { type: "u32" }),
      data_hash: nativeToScVal(new Uint8Array(32).fill(4), { type: "bytes" }),
      challenge_deadline: nativeToScVal(1_800_200_000n, { type: "u64" }),
    }),
    txHash: "c".repeat(64),
    ...overrides,
  };
}

interface FakePage {
  events: Array<Record<string, unknown>>;
  latestLedger: number;
  cursor: string;
}

function fakeServer(pages: FakePage[], latestLedger = 200) {
  const calls: Array<Record<string, unknown>> = [];
  return {
    calls,
    server: {
      getLatestLedger: async () => ({ sequence: latestLedger }) as never,
      getEvents: async (request: Record<string, unknown>) => {
        calls.push(request);
        const page = pages[Math.min(calls.length - 1, pages.length - 1)]!;
        return {
          events: page.events,
          latestLedger: page.latestLedger,
          cursor: page.cursor,
          oldestLedger: 1,
        } as never;
      },
    },
  };
}

function fakeStore(initial: ChainCursorState | null = null) {
  let cursor: ChainCursorState | null = initial;
  const saves: ChainCursorState[] = [];
  const store = {
    loadSyncCursor: async () =>
      cursor ?? {
        network: "testnet",
        contractId: CONTRACT_ID,
        lastLedger: 0n,
        lastEventCursor: null,
      },
    saveSyncCursor: async (next: ChainCursorState) => {
      cursor = next;
      saves.push(next);
    },
    loadBatchByOnchainId: async () => null,
  };
  return { store: store as unknown as ChainSyncStore, saves, current: () => cursor };
}

describe("runChainSync", () => {
  it("handles ignored events and skips unknown batches", async () => {
    const { server, calls } = fakeServer([
      { events: [depositEvent(), proposedEvent()], latestLedger: 101, cursor: "cursor-1" },
    ]);
    const { store, saves } = fakeStore();

    const result = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
      startLedger: 90,
    });

    expect(result).toStrictEqual({
      pages: 1,
      events: 2,
      handled: 1,
      skipped: 1,
      lastLedger: 101,
      cursor: "cursor-1",
    });
    expect(calls[0]).toMatchObject({ startLedger: 90, limit: 100 });
    expect(saves).toHaveLength(1);
    expect(saves[0]).toStrictEqual({
      network: "testnet",
      contractId: CONTRACT_ID,
      lastLedger: 101n,
      lastEventCursor: "cursor-1",
    });
  });

  it("resumes from the stored cursor without calling getLatestLedger", async () => {
    const { server, calls } = fakeServer([
      { events: [], latestLedger: 150, cursor: "cursor-2" },
    ]);
    let latestCalls = 0;
    const counting = {
      ...server,
      getLatestLedger: async () => {
        latestCalls += 1;
        return { sequence: 150 } as never;
      },
    };
    const { store } = fakeStore({
      network: "testnet",
      contractId: CONTRACT_ID,
      lastLedger: 120n,
      lastEventCursor: "cursor-1",
    });

    const result = await runChainSync({
      store,
      server: counting as never,
      network: "testnet",
      contractId: CONTRACT_ID,
    });

    expect(result.pages).toBe(1);
    expect(result.cursor).toBe("cursor-2");
    expect(calls[0]).toMatchObject({ cursor: "cursor-1" });
    expect(calls[0]).not.toHaveProperty("startLedger");
    expect(latestCalls).toBe(0);
  });

  it("pages until a short page and persists each cursor", async () => {
    const { server } = fakeServer(
      [
        { events: [depositEvent(), depositEvent()], latestLedger: 100, cursor: "cursor-1" },
        { events: [depositEvent()], latestLedger: 101, cursor: "cursor-2" },
      ],
    );
    const { store, saves } = fakeStore();

    const result = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
      startLedger: 90,
      limit: 2,
    });

    expect(result.pages).toBe(2);
    expect(result.events).toBe(3);
    expect(result.cursor).toBe("cursor-2");
    expect(saves.map((row) => row.lastEventCursor)).toStrictEqual(["cursor-1", "cursor-2"]);
  });

  it("stops at maxPages so a run stays bounded", async () => {
    const { server } = fakeServer([
      { events: [depositEvent()], latestLedger: 100, cursor: "cursor-1" },
    ]);
    const { store } = fakeStore();

    const result = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
      startLedger: 90,
      limit: 1,
      maxPages: 1,
    });

    expect(result.pages).toBe(1);
    expect(result.events).toBe(1);
    expect(result.cursor).toBe("cursor-1");
  });

  it("skips events from failed transactions", async () => {
    const { server } = fakeServer([
      {
        events: [proposedEvent({ inSuccessfulContractCall: false })],
        latestLedger: 101,
        cursor: "cursor-1",
      },
    ]);
    const { store } = fakeStore();

    const result = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
      startLedger: 90,
    });

    expect(result.events).toBe(1);
    expect(result.handled).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it("processes events when the success flag is missing", async () => {
    const event = proposedEvent() as Record<string, unknown>;
    delete event.inSuccessfulContractCall;
    const { server } = fakeServer([
      { events: [event], latestLedger: 101, cursor: "cursor-1" },
    ]);
    const { store } = fakeStore();

    const result = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
      startLedger: 90,
    });

    // Newer RPC servers omit the flag; the event still parses and the
    // unknown batch skips with a reason instead of wedging the sync.
    expect(result.events).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it("rejects a missing contract ID before touching RPC", async () => {
    const { server } = fakeServer([]);
    const { store } = fakeStore();

    await expect(
      runChainSync({
        store,
        server: server as never,
        network: "testnet",
        contractId: "oops",
      }),
    ).rejects.toMatchObject({ name: "ChainSyncError", code: "NOT_CONFIGURED" });
  });

  it("wraps RPC failures with RPC_FAILED", async () => {
    const { store } = fakeStore();
    const server = {
      getLatestLedger: async () => ({ sequence: 200 }) as never,
      getEvents: async () => {
        throw new Error("boom");
      },
    };

    const error = await runChainSync({
      store,
      server: server as never,
      network: "testnet",
      contractId: CONTRACT_ID,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ChainSyncError);
    expect((error as ChainSyncError).code).toBe("RPC_FAILED");
  });
});
