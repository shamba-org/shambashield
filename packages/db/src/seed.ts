import { createDb } from "./client.ts";
import { orgMembers, organizations, users } from "./schema/index.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";

/** Fixed IDs for the idempotent local demo cooperative. */
export const DEMO_ORG_ID = "018f0000-0000-7000-8000-000000000001";
export const DEMO_USER_ID = "018f0000-0000-7000-8000-000000000002";
export const DEMO_MEMBER_ID = "018f0000-0000-7000-8000-000000000003";

/**
 * Seed the local database with one fake cooperative and one fake agent.
 * Farmer PII is imported separately from tests/fixtures/farmers.csv.
 * Never run seed data against production.
 */
export async function seedFakeData(
  connectionString: string = process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
): Promise<{ orgId: string; userId: string }> {
  if (process.env["NODE_ENV"] === "production") {
    throw new Error("Refuse to run the development seed in production.");
  }

  const handle = createDb(connectionString);
  try {
    const db = handle.db;
    await db
      .insert(users)
      .values({
        id: DEMO_USER_ID,
        email: "demo-agent@shambashield.test",
        name: "Demo Cooperative Agent",
        status: "active",
      })
      .onConflictDoNothing();
    await db
      .insert(organizations)
      .values({
        id: DEMO_ORG_ID,
        name: "Mtwapa Demo Cooperative",
        country: "Kenya",
        region: "Kilifi",
        settlementAddress: "GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN",
        status: "active",
      })
      .onConflictDoNothing();
    await db
      .insert(orgMembers)
      .values({
        id: DEMO_MEMBER_ID,
        userId: DEMO_USER_ID,
        orgId: DEMO_ORG_ID,
        role: "org_admin",
      })
      .onConflictDoNothing();
    return { orgId: DEMO_ORG_ID, userId: DEMO_USER_ID };
  } finally {
    await handle.close();
  }
}
