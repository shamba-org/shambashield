import { auditLog, type Database } from "@shambashield/db";
import { newId } from "../lib/ids.ts";

export interface AuditEntryInput {
  actorType: "user" | "system" | "worker";
  actorId: string | null;
  orgId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
}

/** Append an audit record. Metadata must not contain PII or secrets. */
export async function writeAuditRecord(
  db: Pick<Database, "insert">,
  entry: AuditEntryInput,
): Promise<void> {
  await db.insert(auditLog).values({
    id: newId(),
    actorType: entry.actorType,
    actorId: entry.actorId,
    orgId: entry.orgId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    metadata: entry.metadata,
  });
}
