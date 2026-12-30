import { NotImplementedError } from "@shambashield/shared";

export interface ChainCursorState {
  network: string;
  contractId: string;
  lastLedger: bigint;
  lastEventCursor: string | null;
}

export async function loadCursor(
  _network: string,
  _contractId: string,
): Promise<ChainCursorState> {
  throw new NotImplementedError("loadCursor");
}

export async function saveCursor(_cursor: ChainCursorState): Promise<never> {
  throw new NotImplementedError("saveCursor");
}
