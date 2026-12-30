import { NotImplementedError } from "@shambashield/shared";

/** Create pending claim rows for unpaid enrollments in a triggered batch. */
export async function createPendingClaims(_batchId: string): Promise<never> {
  throw new NotImplementedError("createPendingClaims");
}
