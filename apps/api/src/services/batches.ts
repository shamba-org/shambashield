import { NotImplementedError } from "@shambashield/shared";
import type { BatchInput } from "@shambashield/shared";

export async function createDraftBatch(
  _orgId: string,
  _input: BatchInput,
): Promise<never> {
  throw new NotImplementedError("createDraftBatch");
}

export async function prepareBatch(_batchId: string): Promise<never> {
  throw new NotImplementedError("prepareBatch");
}

export async function confirmBatch(
  _batchId: string,
  _signedXdr: string,
): Promise<never> {
  throw new NotImplementedError("confirmBatch");
}
