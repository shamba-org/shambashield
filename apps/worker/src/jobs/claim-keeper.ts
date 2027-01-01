import {
  buildClaimTx,
  type ClaimTxInput,
  type CoverPoolClient,
  type StellarConfig,
} from "@shambashield/stellar";
import type { Keypair, rpc } from "@stellar/stellar-sdk";
import { idempotencyKey } from "../lib/jobs.ts";
import type { ChainSubmitInput, SubmitDeps } from "../chain/submit.ts";
import {
  submitWithChainIdempotency,
  type ChainTransactionStore,
} from "../chain/idempotency.ts";
import {
  MAX_CLAIM_ATTEMPTS,
  type ClaimKeeperStore,
} from "../payouts/store.ts";

export function claimKeeperKey(enrollmentId: string): string {
  return idempotencyKey("claim", enrollmentId);
}

export interface ClaimKeeperDeps {
  store: ClaimKeeperStore;
  client: Pick<CoverPoolClient, "getBatch" | "isClaimed">;
  config: StellarConfig;
  keeper: Keypair;
  submitServer: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  batchId: string;
  limit?: number;
  buildTx?: (input: ClaimTxInput, config: StellarConfig) => Promise<string>;
  submitTx?: (input: ChainSubmitInput, deps: SubmitDeps) => Promise<{ hash: string; ledger: number }>;
  chainStore?: ChainTransactionStore;
  now?: () => Date;
}

export type ClaimKeeperResult =
  | { action: "swept"; processed: number; submitted: number; healed: number; failed: number }
  | { action: "idle" }
  | { action: "skipped"; reason: "unknown-batch" | "not-triggered" | "chain-not-triggered" };

export type ClaimKeeperErrorCode = "CHAIN_READ_FAILED";

export class ClaimKeeperError extends Error {
  readonly code: ClaimKeeperErrorCode;

  constructor(code: ClaimKeeperErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ClaimKeeperError";
    this.code = code;
  }
}

const DEFAULT_LIMIT = 25;

/**
 * Submit keeper-signed claims for one triggered batch.
 * Chain state decides: a batch that is not Triggered on chain is
 * skipped, and a leaf already claimed heals the local rows instead
 * of resubmitting. One failing claimant never blocks the rest.
 */
export async function runClaimKeeper(deps: ClaimKeeperDeps): Promise<ClaimKeeperResult> {
  const limit = deps.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("limit must be at least 1.");
  }
  const buildTx = deps.buildTx ?? ((input, config) => buildClaimTx(input, config));
  const now = deps.now ?? (() => new Date());

  const batch = await deps.store.loadBatch(deps.batchId);
  if (!batch) {
    return { action: "skipped", reason: "unknown-batch" };
  }
  if (batch.status !== "triggered") {
    return { action: "skipped", reason: "not-triggered" };
  }
  const onchain = await readBatch(deps, batch.onchainBatchId);
  if (!onchain || onchain.status !== "Triggered") {
    return { action: "skipped", reason: "chain-not-triggered" };
  }

  const claimants = await deps.store.loadPendingClaimants(deps.batchId, limit);
  if (claimants.length === 0) {
    return { action: "idle" };
  }

  let submitted = 0;
  let healed = 0;
  let failed = 0;
  for (const claimant of claimants) {
    const claimed = await readClaimed(deps, claimant.leafHash);
    if (claimed) {
      await deps.store.healClaimPaid({
        batchId: batch.id,
        enrollmentId: claimant.enrollmentId,
        wallet: claimant.wallet,
        amountStroops: batch.payoutAmountStroops,
        paidAt: now(),
      });
      healed += 1;
      continue;
    }
    try {
      const unsignedXdr = await buildTx(
        {
          batchId: batch.onchainBatchId,
          wallet: claimant.wallet,
          proof: claimant.proof,
          sourcePublicKey: deps.keeper.publicKey(),
        },
        deps.config,
      );
      const result = await submitWithChainIdempotency(
        {
          kind: "claim",
          idempotencyKey: claimKeeperKey(claimant.enrollmentId),
          unsignedXdr,
        },
        {
          server: deps.submitServer,
          networkPassphrase: deps.config.networkPassphrase,
          keypair: deps.keeper,
          recordHash: async (hash: string) =>
            deps.store.saveClaimSubmitted({
              batchId: batch.id,
              enrollmentId: claimant.enrollmentId,
              wallet: claimant.wallet,
              amountStroops: batch.payoutAmountStroops,
              txHash: hash,
            }),
        },
        deps.chainStore,
        { entityId: claimant.enrollmentId, submitTx: deps.submitTx },
      );
      if (result.skipped) {
        continue;
      }
      submitted += 1;
    } catch (error) {
      const failureCode = error instanceof Error ? error.name : "UnknownError";
      const attempts = await deps.store.recordClaimFailure({
        batchId: batch.id,
        enrollmentId: claimant.enrollmentId,
        wallet: claimant.wallet,
        amountStroops: batch.payoutAmountStroops,
        failureCode,
      });
      if (attempts >= MAX_CLAIM_ATTEMPTS) {
        await deps.store.markEnrollmentException(claimant.enrollmentId);
      }
      failed += 1;
    }
  }
  return { action: "swept", processed: claimants.length, submitted, healed, failed };
}

async function readBatch(deps: ClaimKeeperDeps, onchainBatchId: bigint) {
  try {
    return await deps.client.getBatch(onchainBatchId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ClaimKeeperError(
      "CHAIN_READ_FAILED",
      `failed to read batch ${onchainBatchId}: ${detail}`,
      { cause: error },
    );
  }
}

async function readClaimed(deps: ClaimKeeperDeps, leafHash: string): Promise<boolean> {
  try {
    return await deps.client.isClaimed(leafHash);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ClaimKeeperError(
      "CHAIN_READ_FAILED",
      `failed to read claim marker: ${detail}`,
      { cause: error },
    );
  }
}
