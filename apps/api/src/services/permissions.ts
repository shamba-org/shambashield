import { NotImplementedError } from "@shambashield/shared";

/**
 * Enforce session, organization scope, and role on every request.
 * Roles: org_admin, org_agent, ops.
 */
export async function requireOrgRole(
  _userId: string,
  _orgId: string,
  _role: "org_admin" | "org_agent" | "ops",
): Promise<never> {
  throw new NotImplementedError("requireOrgRole");
}
