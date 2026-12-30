import { and, eq } from "drizzle-orm";
import { chainCursor, type Database } from "@shambashield/db";

export interface ChainCursorState {
  network: string;
  contractId: string;
  lastLedger: bigint;
  lastEventCursor: string | null;
}

/** Load the sync cursor, defaulting to genesis state when never saved. */
export async function loadCursor(
  db: Database,
  network: string,
  contractId: string,
): Promise<ChainCursorState> {
  const rows = await db
    .select({
      network: chainCursor.network,
      contractId: chainCursor.contractId,
      lastLedger: chainCursor.lastLedger,
      lastEventCursor: chainCursor.lastEventCursor,
    })
    .from(chainCursor)
    .where(and(eq(chainCursor.network, network), eq(chainCursor.contractId, contractId)))
    .limit(1);
  return (
    rows[0] ?? { network, contractId, lastLedger: 0n, lastEventCursor: null }
  );
}

/** Save the sync cursor after a fully processed page. */
export async function saveCursor(db: Database, cursor: ChainCursorState): Promise<void> {
  await db
    .insert(chainCursor)
    .values({ ...cursor, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [chainCursor.network, chainCursor.contractId],
      set: {
        lastLedger: cursor.lastLedger,
        lastEventCursor: cursor.lastEventCursor,
        updatedAt: new Date(),
      },
    });
}
