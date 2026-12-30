import {
  isContractId,
  parseContractEvent,
  type StellarNetwork,
} from "@shambashield/stellar";
import type { rpc } from "@stellar/stellar-sdk";
import { handleContractEvent } from "../chain/events.ts";
import type { ChainSyncStore } from "../chain/store.ts";

export interface ChainSyncDeps {
  store: ChainSyncStore;
  server: Pick<rpc.Server, "getEvents" | "getLatestLedger">;
  network: StellarNetwork;
  contractId: string;
  limit?: number;
  maxPages?: number;
  /** First-run backfill start. Later runs resume from the stored cursor. */
  startLedger?: number;
  now?: () => Date;
}

export interface ChainSyncResult {
  pages: number;
  events: number;
  handled: number;
  skipped: number;
  lastLedger: number;
  cursor: string | null;
}

export type ChainSyncErrorCode = "NOT_CONFIGURED" | "RPC_FAILED";

export class ChainSyncError extends Error {
  readonly code: ChainSyncErrorCode;

  constructor(code: ChainSyncErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ChainSyncError";
    this.code = code;
  }
}

const DEFAULT_LIMIT = 100;
const DEFAULT_MAX_PAGES = 20;

/** Sync CoverPool events from the last cursor. Process events idempotently. */
export async function runChainSync(deps: ChainSyncDeps): Promise<ChainSyncResult> {
  if (!isContractId(deps.contractId)) {
    throw new ChainSyncError("NOT_CONFIGURED", "contract ID is not configured.");
  }
  const limit = deps.limit ?? DEFAULT_LIMIT;
  const maxPages = deps.maxPages ?? DEFAULT_MAX_PAGES;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    throw new RangeError("limit must be between 1 and 1000.");
  }
  if (!Number.isInteger(maxPages) || maxPages < 1) {
    throw new RangeError("maxPages must be at least 1.");
  }

  const saved = await deps.store.loadSyncCursor(deps.network, deps.contractId);
  let requestCursor: string | null = saved.lastEventCursor;
  let startLedger: number | null = null;
  if (!requestCursor) {
    startLedger =
      deps.startLedger ??
      (await getLatestLedgerSafely(deps));
  }
  const result: ChainSyncResult = {
    pages: 0,
    events: 0,
    handled: 0,
    skipped: 0,
    lastLedger: Number(saved.lastLedger),
    cursor: saved.lastEventCursor,
  };
  for (let page = 0; page < maxPages; page += 1) {
    const res = await fetchPageSafely(deps, requestCursor, startLedger, limit);
    for (const event of res.events) {
      result.events += 1;
      if (event.inSuccessfulContractCall === false) {
        result.skipped += 1;
        continue;
      }
      const parsed = parseContractEvent({
        topics: event.topic.map((entry) => entry.toXDR("base64")),
        value: event.value.toXDR("base64"),
        ledger: event.ledger,
        txHash: event.txHash,
        ledgerClosedAt: event.ledgerClosedAt,
      });
      const outcome = await handleContractEvent(parsed, { store: deps.store, now: deps.now });
      if (outcome.handled) {
        result.handled += 1;
      } else {
        result.skipped += 1;
      }
    }
    result.pages += 1;
    result.lastLedger = res.latestLedger;
    result.cursor = res.cursor;
    await deps.store.saveSyncCursor({
      network: deps.network,
      contractId: deps.contractId,
      lastLedger: BigInt(res.latestLedger),
      lastEventCursor: res.cursor,
    });
    if (res.events.length < limit) {
      break;
    }
    requestCursor = res.cursor;
    startLedger = null;
  }
  return result;
}

async function getLatestLedgerSafely(deps: ChainSyncDeps): Promise<number> {
  try {
    return (await deps.server.getLatestLedger()).sequence;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ChainSyncError("RPC_FAILED", `getLatestLedger failed: ${detail}`, { cause: error });
  }
}

async function fetchPageSafely(
  deps: ChainSyncDeps,
  cursor: string | null,
  startLedger: number | null,
  limit: number,
) {
  const filters = [{ type: "contract" as const, contractIds: [deps.contractId] }];
  try {
    if (cursor) {
      return await deps.server.getEvents({ filters, cursor, limit });
    }
    return await deps.server.getEvents({ filters, startLedger: startLedger ?? 0, limit });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ChainSyncError("RPC_FAILED", `getEvents failed: ${detail}`, { cause: error });
  }
}
