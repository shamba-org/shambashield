import { NotImplementedError } from "@shambashield/shared";

/** Sync CoverPool events from the last cursor. Process events idempotently. */
export async function runChainSync(): Promise<never> {
  throw new NotImplementedError("chain-sync job");
}
