import { NotImplementedError } from "@shambashield/shared";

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
export async function writeAuditRecord(_entry: AuditEntryInput): Promise<never> {
  throw new NotImplementedError("writeAuditRecord");
}
