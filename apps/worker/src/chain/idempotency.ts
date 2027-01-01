import {
  drizzleChainTxStore,
  type ChainTransactionRecord,
  type ChainTransactionStatus,
  type ChainTransactionStore,
} from "@shambashield/db";
import {
  SubmitError,
  submitWithRecord,
  type ChainSubmitInput,
  type SubmitDeps,
  type SubmittedTransaction,
} from "./submit.ts";

export { drizzleChainTxStore };
export type {
  ChainTransactionRecord,
  ChainTransactionStatus,
  ChainTransactionStore,
};

const MAX_ERROR_LENGTH = 1_000;

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, MAX_ERROR_LENGTH);
}

export type IdempotentSubmitResult =
  | {
      skipped: true;
      txHash: string | null;
      status: ChainTransactionStatus;
    }
  | {
      skipped: false;
      txHash: string;
      ledger: number;
    };

/**
 * Submit at most once per idempotency key. Without a store this is the
 * old behavior; with a store, a prior pending/submitted/confirmed key
 * returns skipped instead of sending a second transaction.
 */
export async function submitWithChainIdempotency(
  input: ChainSubmitInput,
  deps: SubmitDeps,
  store: ChainTransactionStore | undefined,
  options: {
    entityId?: string | null;
    submitTx?: (
      input: ChainSubmitInput,
      deps: SubmitDeps,
    ) => Promise<SubmittedTransaction>;
  } = {},
): Promise<IdempotentSubmitResult> {
  const submitTx = options.submitTx ?? submitWithRecord;
  if (!store) {
    const submitted = await submitTx(input, deps);
    return { skipped: false, txHash: submitted.hash, ledger: submitted.ledger };
  }

  const reservation = await store.reserve({
    kind: input.kind,
    idempotencyKey: input.idempotencyKey,
    entityId: options.entityId ?? null,
  });
  if (!reservation.acquired) {
    return {
      skipped: true,
      txHash: reservation.row.txHash,
      status: reservation.row.status,
    };
  }

  let recordedHash: string | null = null;
  try {
    const submitted = await submitTx(input, {
      ...deps,
      recordHash: async (hash: string) => {
        await store.markSubmitted(reservation.row.id, hash);
        recordedHash = hash;
        await deps.recordHash(hash);
      },
    });
    await store.markConfirmed(reservation.row.id, submitted.hash);
    return { skipped: false, txHash: submitted.hash, ledger: submitted.ledger };
  } catch (error) {
    // Before a hash is recorded, the send either never happened or was
    // rejected, so the key can be retried. A FAILED confirmation is also
    // safe to retry. A timeout or local persistence error after submit
    // keeps the row submitted so the next sweep cannot double-send.
    const confirmedFailed =
      error instanceof SubmitError && error.code === "CONFIRM_FAILED";
    if (recordedHash === null || confirmedFailed) {
      await store.markFailed(reservation.row.id, errorMessage(error)).catch(() => {});
    }
    throw error;
  }
}
