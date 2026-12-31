import { orgMembers, type Database } from "@shambashield/db";
import { and, eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";

export type OrgRole = "org_admin" | "org_agent";

/**
 * Enforce organization scope and role. org_admin satisfies any role.
 * Unknown membership and weak roles fail with 403, never 404, so
 * membership cannot be probed through error codes.
 */
export async function requireOrgRole(
  db: Database,
  userId: string,
  orgId: string,
  role: OrgRole,
): Promise<OrgRole> {
  const rows = await db
    .select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.userId, userId), eq(orgMembers.orgId, orgId)))
    .limit(1);
  const actual = rows[0]?.role;
  if (actual === undefined) {
    throw new ApiProblem(403, "FORBIDDEN", "This account cannot access the organization.");
  }
  if (actual !== "org_admin" && actual !== role) {
    throw new ApiProblem(403, "FORBIDDEN", "This action needs the org_admin role.");
  }
  return actual;
}

export async function requireOrgMember(
  db: Database,
  userId: string,
  orgId: string,
): Promise<OrgRole> {
  return requireOrgRole(db, userId, orgId, "org_agent");
}

/**
 * Platform operations access. The pilot gates ops routes on an explicit
 * allow-list of admin emails instead of cooperative roles, so a coop
 * admin never sees another org's exceptions or reconciliation rows.
 */
export function requireOpsAccess(email: string, opsAdminEmails: readonly string[]): void {
  if (!opsAdminEmails.includes(email.toLowerCase())) {
    throw new ApiProblem(403, "FORBIDDEN", "This account cannot access operations.");
  }
}
