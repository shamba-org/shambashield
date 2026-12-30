import { NotImplementedError } from "@shambashield/shared";

export interface ParsedContractEvent {
  type: string;
  version: number;
  batchId: bigint | null;
  ledger: number;
  txHash: string;
}

/**
 * Parse a raw Soroban contract event.
 * Unknown event versions must fail closed and alert operations.
 */
export function parseContractEvent(_raw: unknown): ParsedContractEvent {
  throw new NotImplementedError("parseContractEvent");
}
