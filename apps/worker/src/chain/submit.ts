import { Transaction, TransactionBuilder, type Keypair, type rpc } from "@stellar/stellar-sdk";

export interface ChainSubmitInput {
  kind: string;
  idempotencyKey: string;
  unsignedXdr: string;
}

export interface SubmitDeps {
  server: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  networkPassphrase: string;
  /** Keeper signer. Omit when submitting an already-signed envelope. */
  keypair?: Keypair;
  /**
   * Persist the hash before the confirmation wait. Must be idempotent:
   * a DUPLICATE submit replays a hash that may already be recorded.
   */
  recordHash: (hash: string) => Promise<void>;
  pollIntervalMs?: number;
  confirmTimeoutMs?: number;
  submitRetries?: number;
}

export interface SubmittedTransaction {
  hash: string;
  ledger: number;
}

export type SubmitErrorCode = "INVALID_XDR" | "SUBMIT_FAILED" | "CONFIRM_FAILED" | "CONFIRM_TIMEOUT";

export class SubmitError extends Error {
  readonly code: SubmitErrorCode;

  constructor(code: SubmitErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SubmitError";
    this.code = code;
  }
}

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_CONFIRM_TIMEOUT_MS = 60_000;
const DEFAULT_SUBMIT_RETRIES = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Simulate, sign, submit, and record the transaction hash.
 *
 * Signs when a keypair is given, sends once, records the hash, then
 * polls for confirmation. Never resubmits after an ambiguous failure:
 * poll errors and timeouts throw without sending again, so the caller
 * can re-check chain state first.
 */
export async function submitWithRecord(
  input: ChainSubmitInput,
  deps: SubmitDeps,
): Promise<SubmittedTransaction> {
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const confirmTimeoutMs = deps.confirmTimeoutMs ?? DEFAULT_CONFIRM_TIMEOUT_MS;
  const submitRetries = deps.submitRetries ?? DEFAULT_SUBMIT_RETRIES;

  let transaction: Transaction;
  try {
    const parsed = TransactionBuilder.fromXDR(input.unsignedXdr, deps.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      throw new Error("fee-bump envelopes are not supported.");
    }
    if (deps.keypair) {
      parsed.sign(deps.keypair);
    }
    transaction = parsed;
  } catch (error) {
    throw new SubmitError("INVALID_XDR", `${input.kind}: invalid transaction XDR.`, {
      cause: error,
    });
  }

  let hash: string | null = null;
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await deps.server.sendTransaction(transaction);
    } catch (error) {
      throw new SubmitError("SUBMIT_FAILED", `${input.kind}: submit request failed.`, {
        cause: error,
      });
    }
    if (response.status === "PENDING" || response.status === "DUPLICATE") {
      hash = response.hash;
      break;
    }
    if (response.status === "TRY_AGAIN_LATER" && attempt <= submitRetries) {
      await sleep(pollIntervalMs);
      continue;
    }
    throw new SubmitError("SUBMIT_FAILED", `${input.kind}: submit rejected (${response.status}).`);
  }

  await deps.recordHash(hash);

  const deadline = Date.now() + confirmTimeoutMs;
  let lastPollError: unknown = null;
  for (;;) {
    try {
      const tx = await deps.server.getTransaction(hash);
      if (tx.status === "SUCCESS") {
        return { hash, ledger: tx.ledger };
      }
      if (tx.status === "FAILED") {
        throw new SubmitError("CONFIRM_FAILED", `${input.kind}: transaction ${hash} failed.`);
      }
    } catch (error) {
      if (error instanceof SubmitError) {
        throw error;
      }
      lastPollError = error;
    }
    if (Date.now() >= deadline) {
      throw new SubmitError(
        "CONFIRM_TIMEOUT",
        `${input.kind}: no confirmation for ${hash} in time.`,
        { cause: lastPollError },
      );
    }
    await sleep(pollIntervalMs);
  }
}
