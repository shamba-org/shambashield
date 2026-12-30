import { NotImplementedError } from "@shambashield/shared";

/**
 * Prepare unsigned XDR for a cooperative or admin wallet to sign.
 * The API must never sign these transactions.
 */
export async function prepareUnsignedXdr(
  _action: string,
  _entityId: string,
): Promise<never> {
  throw new NotImplementedError("prepareUnsignedXdr");
}
