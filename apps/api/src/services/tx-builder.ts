import {
  buildChallengeTx,
  buildClaimTx,
  buildCreateBatchTx,
  buildResolveTx,
  TxBuildError,
  type ChallengeTxInput,
  type ClaimTxInput,
  type CreateBatchTxInput,
  type ResolveTxInput,
  type StellarConfig,
  type TxServer,
} from "@shambashield/stellar";
import type { ChainTransactionStore } from "@shambashield/db";
import {
  Transaction,
  TransactionBuilder,
  type rpc,
} from "@stellar/stellar-sdk";
import { ApiProblem } from "../lib/http.ts";

export type PrepareTxRequest =
  | { action: "create_batch"; input: CreateBatchTxInput }
  | { action: "challenge_observation"; input: ChallengeTxInput }
  | { action: "resolve_batch"; input: ResolveTxInput }
  | { action: "claim"; input: ClaimTxInput };

export interface PreparedTx {
  functionName: string;
  unsignedXdr: string;
  network: string;
}

export interface SubmitSignedXdrDeps {
  server: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  networkPassphrase: string;
  pollIntervalMs?: number;
  confirmTimeoutMs?: number;
  idempotency?: {
    store: ChainTransactionStore;
    kind: string;
    idempotencyKey: string;
    entityId?: string | null;
  };
}

export interface SubmittedTx {
  hash: string;
  ledger: number;
}

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_CONFIRM_TIMEOUT_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Prepare unsigned XDR for a cooperative or admin wallet to sign.
 * The API must never sign these transactions.
 */
export async function prepareUnsignedXdr(
  request: PrepareTxRequest,
  config: StellarConfig,
  server?: TxServer,
): Promise<PreparedTx> {
  if (!config.coverPoolContractId) {
    throw new ApiProblem(
      503,
      "CHAIN_NOT_CONFIGURED",
      "The CoverPool contract is not deployed on this network yet.",
    );
  }
  try {
    switch (request.action) {
      case "create_batch":
        return {
          functionName: "create_batch",
          unsignedXdr: await buildCreateBatchTx(request.input, config, server),
          network: config.network,
        };
      case "challenge_observation":
        return {
          functionName: "challenge_observation",
          unsignedXdr: await buildChallengeTx(request.input, config, server),
          network: config.network,
        };
      case "resolve_batch":
        return {
          functionName: "resolve_batch",
          unsignedXdr: await buildResolveTx(request.input, config, server),
          network: config.network,
        };
      case "claim":
        return {
          functionName: "claim",
          unsignedXdr: await buildClaimTx(request.input, config, server),
          network: config.network,
        };
    }
  } catch (error) {
    throw mapBuildError(error);
  }
}

async function waitForConfirmation(
  hash: string,
  deps: Pick<SubmitSignedXdrDeps, "server" | "pollIntervalMs" | "confirmTimeoutMs">,
): Promise<number> {
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const confirmTimeoutMs = deps.confirmTimeoutMs ?? DEFAULT_CONFIRM_TIMEOUT_MS;
  const started = Date.now();
  for (;;) {
    let receipt;
    try {
      receipt = await deps.server.getTransaction(hash);
    } catch (error) {
      throw new ApiProblem(
        502,
        "CONFIRM_FAILED",
        `Transaction confirmation lookup failed: ${detailOf(error)}`,
      );
    }
    if (receipt.status === "SUCCESS") {
      return receipt.ledger;
    }
    if (receipt.status === "FAILED") {
      throw new ApiProblem(409, "TRANSACTION_FAILED", "The transaction failed on chain.");
    }
    if (Date.now() - started > confirmTimeoutMs) {
      throw new ApiProblem(
        504,
        "CONFIRM_TIMEOUT",
        "The transaction did not confirm in time. Check the hash before retrying.",
      );
    }
    await sleep(pollIntervalMs);
  }
}

/**
 * Submit a wallet-signed envelope once and wait for confirmation.
 * Unsigned envelopes are rejected: the API never signs. When an
 * idempotency key is provided, the chain_transactions row reserves the
 * key before send and a repeated call waits on the recorded hash instead
 * of sending a second transaction.
 */
export async function submitSignedXdr(
  signedXdr: string,
  deps: SubmitSignedXdrDeps,
): Promise<SubmittedTx> {
  let transaction: Transaction;
  try {
    const parsed = TransactionBuilder.fromXDR(signedXdr, deps.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      throw new Error("fee-bump envelopes are not supported.");
    }
    transaction = parsed;
  } catch (error) {
    throw new ApiProblem(400, "INVALID_XDR", "The signed transaction envelope is invalid.", {
      cause: error instanceof Error ? error.message : String(error),
    });
  }
  if (transaction.signatures.length === 0) {
    throw new ApiProblem(
      400,
      "UNSIGNED_TRANSACTION",
      "The envelope carries no signature. Sign it in the wallet first.",
    );
  }

  const idem = deps.idempotency;
  let reservationId: string | null = null;
  if (idem) {
    const reservation = await idem.store.reserve({
      kind: idem.kind,
      idempotencyKey: idem.idempotencyKey,
      entityId: idem.entityId ?? null,
    });
    if (!reservation.acquired) {
      const row = reservation.row;
      if (row.txHash === null) {
        throw new ApiProblem(
          409,
          "TRANSACTION_IN_PROGRESS",
          "An earlier submission for this action is still pending. Try again shortly.",
        );
      }
      try {
        const ledger = await waitForConfirmation(row.txHash, deps);
        if (row.status !== "confirmed") {
          await idem.store.markConfirmed(row.id, row.txHash);
        }
        return { hash: row.txHash, ledger };
      } catch (error) {
        if (
          row.status !== "confirmed" &&
          error instanceof ApiProblem &&
          error.code === "TRANSACTION_FAILED"
        ) {
          await idem.store.markFailed(row.id, error.message).catch(() => {});
        }
        throw error;
      }
    }
    reservationId = reservation.row.id;
  }

  const failedBeforeHash = async (reason: string): Promise<void> => {
    if (idem && reservationId !== null) {
      await idem.store.markFailed(reservationId, reason).catch(() => {});
    }
  };

  let send;
  try {
    send = await deps.server.sendTransaction(transaction);
  } catch (error) {
    await failedBeforeHash(detailOf(error));
    throw new ApiProblem(
      502,
      "SUBMIT_FAILED",
      `Transaction submission failed: ${detailOf(error)}`,
    );
  }
  if (send.status !== "PENDING" && send.status !== "DUPLICATE") {
    await failedBeforeHash(`submit status ${send.status}`);
    throw new ApiProblem(
      502,
      "SUBMIT_FAILED",
      `Transaction submission failed with status ${send.status}.`,
    );
  }

  if (idem && reservationId !== null) {
    try {
      await idem.store.markSubmitted(reservationId, send.hash);
    } catch (error) {
      throw new ApiProblem(
        502,
        "SUBMIT_FAILED",
        `Transaction was sent but its hash could not be recorded: ${detailOf(error)}`,
      );
    }
  }

  try {
    const ledger = await waitForConfirmation(send.hash, deps);
    if (idem && reservationId !== null) {
      await idem.store.markConfirmed(reservationId, send.hash);
    }
    return { hash: send.hash, ledger };
  } catch (error) {
    if (
      idem &&
      reservationId !== null &&
      error instanceof ApiProblem &&
      error.code === "TRANSACTION_FAILED"
    ) {
      await idem.store.markFailed(reservationId, error.message).catch(() => {});
    }
    throw error;
  }
}

function mapBuildError(error: unknown): ApiProblem {
  if (error instanceof ApiProblem) {
    return error;
  }
  if (error instanceof TxBuildError) {
    switch (error.code) {
      case "NOT_CONFIGURED":
        return new ApiProblem(503, "CHAIN_NOT_CONFIGURED", error.message);
      case "INVALID_INPUT":
        return new ApiProblem(400, "INVALID_TX_INPUT", error.message);
      case "SIMULATION_FAILED":
        return new ApiProblem(409, "SIMULATION_FAILED", friendlySimulationError(error.message));
      case "RPC_ERROR":
        return new ApiProblem(502, "CHAIN_RPC_ERROR", error.message);
    }
  }
  if (error instanceof RangeError) {
    return new ApiProblem(400, "INVALID_TX_INPUT", error.message);
  }
  return new ApiProblem(
    500,
    "INTERNAL_ERROR",
    "Transaction preparation failed unexpectedly.",
  );
}

const CONTRACT_ERROR_MESSAGES: Record<number, string> = {
  8: "Enrollment is paused on the contract.",
  9: "This cooperative wallet is not registered on the contract.",
  10: "The season dates must be in the future and in the right order.",
  11: "The batch size is not allowed by the contract.",
  12: "The payout amount is not allowed by the contract.",
  13: "The pool does not have enough free capital for this batch.",
  16: "Another batch already has an open proposal.",
  17: "The batch is not ready for an observation yet.",
  18: "The observation window for this batch has closed.",
  19: "The oracle signatures are not valid.",
  27: "The challenge window is still open.",
  28: "The payout would exceed the batch liability.",
  29: "The batch ID is not valid.",
};

/** Turn a Soroban contract error code into a plain sentence. */
function friendlySimulationError(message: string): string {
  const match = /Error\(Contract, #(\d+)\)/.exec(message);
  if (match) {
    const friendly = CONTRACT_ERROR_MESSAGES[Number(match[1])];
    if (friendly) {
      return friendly;
    }
    return `The contract rejected this transaction (code ${match[1]}).`;
  }
  return `The transaction could not be simulated: ${message}`;
}

function detailOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
