import { NotImplementedError } from "@shambashield/shared";

export interface ChainSubmitInput {
  kind: string;
  idempotencyKey: string;
  unsignedXdr: string;
}

/**
 * Simulate, sign, submit, and record the transaction hash.
 * Do not retry an ambiguous failed transaction without checking chain state first.
 */
export async function submitWithRecord(_input: ChainSubmitInput): Promise<never> {
  throw new NotImplementedError("submitWithRecord");
}
