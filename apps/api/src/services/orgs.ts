import { organizations, orgMembers, type Database } from "@shambashield/db";
import { asc, eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";

export interface OrganizationSummary {
  id: string;
  name: string;
  country: string;
  region: string;
  settlementAddress: string;
  status: "invited" | "active" | "suspended";
  createdAt: string;
  updatedAt: string;
}

type OrganizationRow = Pick<
  typeof organizations.$inferSelect,
  | "id"
  | "name"
  | "country"
  | "region"
  | "settlementAddress"
  | "status"
  | "createdAt"
  | "updatedAt"
>;

function serializeOrganization(row: OrganizationRow): OrganizationSummary {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    region: row.region,
    settlementAddress: row.settlementAddress,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listOrganizations(
  db: Database,
  userId: string,
): Promise<OrganizationSummary[]> {
  const rows = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      country: organizations.country,
      region: organizations.region,
      settlementAddress: organizations.settlementAddress,
      status: organizations.status,
      createdAt: organizations.createdAt,
      updatedAt: organizations.updatedAt,
    })
    .from(organizations)
    .innerJoin(orgMembers, eq(orgMembers.orgId, organizations.id))
    .where(eq(orgMembers.userId, userId))
    .orderBy(asc(organizations.name));
  return rows.map(serializeOrganization);
}

export async function getOrganization(db: Database, orgId: string): Promise<OrganizationSummary> {
  const rows = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
  const row = rows[0];
  if (row === undefined) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  return serializeOrganization(row);
}
