import {
  buildFinalizeTx,
  type CoverPoolClient,
  type FinalizeTxInput,
  type OnChainBatchStatus,
  type StellarConfig,
  type TxServer,
} from "@shambashield/stellar";
import type { Keypair, rpc } from "@stellar/stellar-sdk";
import { idempotencyKey } from "../lib/jobs.ts";
import type { ChainSubmitInput, SubmitDeps } from "../chain/submit.ts";
import {
  submitWithChainIdempotency,
  type ChainTransactionStore,
} from "../chain/idempotency.ts";
import type { ProposalStore } from "../weather/store.ts";

export function finalizeReadyKey(batchId: string): string {
  return idempotencyKey("finalize", batchId);
}

export type FinalizeErrorCode = "BATCH_NOT_FOUND" | "BATCH_NOT_READY" | "BUILD_FAILED" | "SUBMIT_FAILED";

export class FinalizeError extends Error {
  readonly code: FinalizeErrorCode;

  constructor(code: FinalizeErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "FinalizeError";
    this.code = code;
  }
}

export type FinalizeSkipReason =
  | "not-proposed"
  | "challenge-window-open"
  | "disputed"
  | "already-final"
  | "submission-in-flight";

export interface FinalizeResult {
  batchId: string;
  finalized: boolean;
  reason: FinalizeSkipReason | null;
  txHash: string | null;
  status: OnChainBatchStatus | null;
}

export interface FinalizeReadyDeps {
  store: ProposalStore;
  poolClient: Pick<CoverPoolClient, "getBatch">;
  txServer: TxServer;
  submitServer: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  stellarConfig: StellarConfig;
  keeperAddress: string;
  keeperKeypair: Keypair;
  buildFinalizeTx?: (
    input: FinalizeTxInput,
    config: StellarConfig,
    server?: TxServer,
  ) => Promise<string>;
  submitTx?: (input: ChainSubmitInput, deps: SubmitDeps) => Promise<{ hash: string; ledger: number }>;
  chainStore?: ChainTransactionStore;
  now?: () => Date;
  poll?: { pollIntervalMs?: number; confirmTimeoutMs?: number };
}

/** Submit `finalize_batch` once the challenge window closes. Chain state decides. */
export async function runFinalizeReady(
  batchId: string,
  deps: FinalizeReadyDeps,
): Promise<FinalizeResult> {
  const now = deps.now?.() ?? new Date();
  const batch = await deps.store.loadBatchForWeather(batchId);
  if (!batch) {
    throw new FinalizeError("BATCH_NOT_FOUND", `batch ${batchId} not found.`);
  }
  if (batch.onchainBatchId === null) {
    throw new FinalizeError("BATCH_NOT_READY", `batch ${batchId} is not on chain yet.`);
  }
  const onchainBatchId = batch.onchainBatchId;

  let onchain;
  try {
    onchain = await deps.poolClient.getBatch(onchainBatchId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new FinalizeError("BATCH_NOT_READY", `on-chain check failed: ${detail}`, { cause: error });
  }
  if (!onchain) {
    throw new FinalizeError("BATCH_NOT_READY", `on-chain batch ${onchainBatchId} is missing.`);
  }
  const idle = (reason: FinalizeSkipReason): FinalizeResult => ({
    batchId,
    finalized: false,
    reason,
    txHash: null,
    status: onchain.status,
  });
  switch (onchain.status) {
    case "Active":
      return idle("not-proposed");
    case "Disputed":
      return idle("disputed");
    case "Triggered":
    case "Expired": {
      await mirrorOutcome(deps.store, batchId, onchain.status);
      return idle("already-final");
    }
    case "Proposed":
      break;
  }

  if (onchain.challengeDeadline === null) {
    throw new FinalizeError(
      "BATCH_NOT_READY",
      `on-chain batch ${onchainBatchId} is Proposed without a challenge deadline.`,
    );
  }
  if (now.getTime() < Number(onchain.challengeDeadline) * 1000) {
    return idle("challenge-window-open");
  }

  const buildTx = deps.buildFinalizeTx ?? buildFinalizeTx;
  let unsignedXdr: string;
  try {
    unsignedXdr = await buildTx(
      { batchId: onchainBatchId, sourcePublicKey: deps.keeperAddress },
      deps.stellarConfig,
      deps.txServer,
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new FinalizeError("BUILD_FAILED", `finalize build failed: ${detail}`, { cause: error });
  }

  let txHash: string;
  try {
    const submitted = await submitWithChainIdempotency(
      {
        kind: "finalize-batch",
        idempotencyKey: finalizeReadyKey(batchId),
        unsignedXdr,
      },
      {
        server: deps.submitServer,
        networkPassphrase: deps.stellarConfig.networkPassphrase,
        keypair: deps.keeperKeypair,
        // The chain_transactions row is the finalize record; chain sync
        // still mirrors the batch_finalized event into local tables.
        recordHash: async () => {},
        pollIntervalMs: deps.poll?.pollIntervalMs,
        confirmTimeoutMs: deps.poll?.confirmTimeoutMs,
      },
      deps.chainStore,
      { entityId: batchId, submitTx: deps.submitTx },
    );
    if (submitted.skipped) {
      if (submitted.status === "confirmed") {
        return {
          batchId,
          finalized: true,
          reason: null,
          txHash: submitted.txHash,
          status: null,
        };
      }
      return {
        batchId,
        finalized: false,
        reason: "submission-in-flight",
        txHash: submitted.txHash,
        status: onchain.status,
      };
    }
    txHash = submitted.txHash;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new FinalizeError("SUBMIT_FAILED", `finalize submit failed: ${detail}`, { cause: error });
  }

  try {
    const settled = await deps.poolClient.getBatch(onchainBatchId);
    if (settled && (settled.status === "Triggered" || settled.status === "Expired")) {
      await mirrorOutcome(deps.store, batchId, settled.status);
      return { batchId, finalized: true, reason: null, txHash, status: settled.status };
    }
  } catch {
    // Confirmed but unreadable: chain sync reconciles the mirror.
  }
  return { batchId, finalized: true, reason: null, txHash, status: null };
}

async function mirrorOutcome(
  store: ProposalStore,
  batchId: string,
  status: "Triggered" | "Expired",
): Promise<void> {
  await store.setProposalStatus(batchId, "finalized");
  await store.setBatchStatus(batchId, status === "Triggered" ? "triggered" : "expired");
}
