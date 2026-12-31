import {
  farmerPayoutAccounts,
  farmers,
  organizations,
  type Database,
} from "@shambashield/db";
import type { FarmerInput } from "@shambashield/shared";
import { and, eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";
import { hashPhone } from "../lib/pii.ts";

export interface EligibilityResult {
  eligible: true;
  warnings: string[];
}

/**
 * Validate org state and duplicates before a farmer is created.
 * Hard duplicates throw; a phone match returns a warning because
 * shared household phones are legitimate.
 */
export async function assertFarmerEligible(
  db: Pick<Database, "select">,
  orgId: string,
  input: FarmerInput,
): Promise<EligibilityResult> {
  const orgRows = await db
    .select({ id: organizations.id, status: organizations.status })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  const org = orgRows[0];
  if (org === undefined) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  if (org.status !== "active") {
    throw new ApiProblem(409, "ORG_NOT_ACTIVE", "Organization is not active.");
  }

  const refRows = await db
    .select({ id: farmers.id })
    .from(farmers)
    .where(and(eq(farmers.orgId, orgId), eq(farmers.externalRef, input.externalRef)))
    .limit(1);
  if (refRows.length > 0) {
    throw new ApiProblem(
      409,
      "DUPLICATE_FARMER",
      `external_ref ${input.externalRef} already exists in this organization.`,
    );
  }

  const walletRows = await db
    .select({ id: farmerPayoutAccounts.id })
    .from(farmerPayoutAccounts)
    .innerJoin(farmers, eq(farmerPayoutAccounts.farmerId, farmers.id))
    .where(
      and(
        eq(farmers.orgId, orgId),
        eq(farmerPayoutAccounts.stellarAddress, input.payoutAddress),
        eq(farmerPayoutAccounts.status, "active"),
      ),
    )
    .limit(1);
  if (walletRows.length > 0) {
    throw new ApiProblem(
      409,
      "DUPLICATE_WALLET",
      "payout_address is already used in this organization.",
    );
  }

  const phoneRows = await db
    .select({ id: farmers.id })
    .from(farmers)
    .where(and(eq(farmers.orgId, orgId), eq(farmers.phoneHash, hashPhone(input.phone))))
    .limit(1);
  return {
    eligible: true,
    warnings:
      phoneRows.length > 0
        ? ["Phone number matches another farmer in this organization."]
        : [],
  };
}
