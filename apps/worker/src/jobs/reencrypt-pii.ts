import { farmers, type Database } from "@shambashield/db";
import { activePiiKeyVersion, reencryptPii } from "@shambashield/shared/pii";
import { asc, eq, notLike, or } from "drizzle-orm";

export interface ReencryptPiiResult {
  activeVersion: string;
  scanned: number;
  reencrypted: number;
}

export interface ReencryptPiiOptions {
  batchSize?: number;
}

const DEFAULT_BATCH_SIZE = 500;

/**
 * Move farmer PII ciphertexts to the active key-ring version. Updates are
 * idempotent and commit per batch, so a failed run can be retried safely.
 */
export async function runReencryptPii(
  db: Database,
  options: ReencryptPiiOptions = {},
): Promise<ReencryptPiiResult> {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new RangeError("PII re-encryption batch size must be a positive integer.");
  }
  const activeVersion = activePiiKeyVersion();
  const currentPrefix = `${activeVersion}.`;
  let scanned = 0;
  let reencrypted = 0;

  for (;;) {
    const rows = await db
      .select({
        id: farmers.id,
        fullNameEnc: farmers.fullNameEnc,
        phoneEnc: farmers.phoneEnc,
      })
      .from(farmers)
      .where(
        or(
          notLike(farmers.fullNameEnc, `${currentPrefix}%`),
          notLike(farmers.phoneEnc, `${currentPrefix}%`),
        ),
      )
      .orderBy(asc(farmers.id))
      .limit(batchSize);
    if (rows.length === 0) {
      break;
    }

    const updates = rows.map((row) => ({
      id: row.id,
      fullNameEnc: row.fullNameEnc.startsWith(currentPrefix)
        ? row.fullNameEnc
        : reencryptPii(row.fullNameEnc),
      phoneEnc: row.phoneEnc.startsWith(currentPrefix)
        ? row.phoneEnc
        : reencryptPii(row.phoneEnc),
    }));

    await db.transaction(async (tx) => {
      for (const row of updates) {
        await tx
          .update(farmers)
          .set({
            fullNameEnc: row.fullNameEnc,
            phoneEnc: row.phoneEnc,
          })
          .where(eq(farmers.id, row.id));
      }
    });
    scanned += rows.length;
    reencrypted += rows.length;
  }

  return { activeVersion, scanned, reencrypted };
}
