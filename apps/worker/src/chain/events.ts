import { NotImplementedError } from "@shambashield/shared";
import type { ParsedContractEvent } from "@shambashield/stellar";

/**
 * Apply one chain event to the database idempotently.
 * Chain state is the source of truth for batch state, claims, and pool balance.
 */
export async function handleContractEvent(
  _event: ParsedContractEvent,
): Promise<never> {
  throw new NotImplementedError("handleContractEvent");
}
