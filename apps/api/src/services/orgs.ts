import { organizations, type Database } from "@shambashield/db";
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

function serializeOrganization(row: typeof organizations.$inferSelect): OrganizationSummary {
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

export async function listOrganizations(db: Database): Promise<OrganizationSummary[]> {
  const rows = await db.select().from(organizations).orderBy(asc(organizations.name));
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
