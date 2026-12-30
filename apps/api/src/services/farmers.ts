import {
  consents,
  farmerPayoutAccounts,
  farmers,
  organizations,
  orgMembers,
  type Database,
} from "@shambashield/db";
import {
  farmerMaskedSchema,
  type FarmerInput,
  type FarmerMasked,
} from "@shambashield/shared";
import { and, asc, eq } from "drizzle-orm";
import { parseFarmerCsv } from "../lib/csv.ts";
import { gridCellForCoordinates } from "../lib/grid.ts";
import { ApiProblem } from "../lib/http.ts";
import { newId } from "../lib/ids.ts";
import { decryptPii, encryptPii, hashPhone, maskPhone } from "../lib/pii.ts";
import { writeAuditRecord } from "./audit.ts";

export interface FarmerImportResult {
  importedCount: number;
  warnings: string[];
  farmers: FarmerMasked[];
}

export async function listFarmers(db: Database, orgId: string): Promise<FarmerMasked[]> {
  const rows = await db
    .select({
      id: farmers.id,
      orgId: farmers.orgId,
      externalRef: farmers.externalRef,
      fullNameEnc: farmers.fullNameEnc,
      phoneEnc: farmers.phoneEnc,
      gridCellId: farmers.gridCellId,
      status: farmers.status,
      payoutAddress: farmerPayoutAccounts.stellarAddress,
      payoutProvider: farmerPayoutAccounts.provider,
    })
    .from(farmers)
    .innerJoin(
      farmerPayoutAccounts,
      and(
        eq(farmerPayoutAccounts.farmerId, farmers.id),
        eq(farmerPayoutAccounts.status, "active"),
      ),
    )
    .where(eq(farmers.orgId, orgId))
    .orderBy(asc(farmers.externalRef));

  return rows.map((row) =>
    farmerMaskedSchema.parse({
      id: row.id,
      orgId: row.orgId,
      externalRef: row.externalRef,
      displayName: decryptPii(row.fullNameEnc),
      maskedPhone: maskPhone(decryptPii(row.phoneEnc)),
      gridCellId: row.gridCellId,
      payoutAddress: row.payoutAddress,
      payoutProvider: row.payoutProvider,
      status: row.status,
    }),
  );
}

function maskImportedFarmer(
  id: string,
  orgId: string,
  input: FarmerInput,
  gridCellId: string,
): FarmerMasked {
  return farmerMaskedSchema.parse({
    id,
    orgId,
    externalRef: input.externalRef,
    displayName: input.fullName,
    maskedPhone: maskPhone(input.phone),
    gridCellId,
    payoutAddress: input.payoutAddress,
    payoutProvider: input.payoutProvider,
    status: "active",
  });
}

export async function importFarmers(
  db: Database,
  orgId: string,
  csv: string,
): Promise<FarmerImportResult> {
  const inputs = parseFarmerCsv(csv);

  return db.transaction(async (tx) => {
    const orgRows = await tx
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

    const memberRows = await tx
      .select({ userId: orgMembers.userId, role: orgMembers.role })
      .from(orgMembers)
      .where(eq(orgMembers.orgId, orgId))
      .orderBy(asc(orgMembers.createdAt));
    const member = memberRows.find((row) => row.role === "org_admin") ?? memberRows[0];
    if (member === undefined) {
      throw new ApiProblem(
        409,
        "ORG_MEMBER_REQUIRED",
        "This cooperative has no member to record consent. Run the local database seed first.",
      );
    }

    const existingFarmers = await tx
      .select({ externalRef: farmers.externalRef, phoneHash: farmers.phoneHash })
      .from(farmers)
      .where(eq(farmers.orgId, orgId));
    const existingRefs = new Set(existingFarmers.map((row) => row.externalRef));
    const existingPhones = new Set(existingFarmers.map((row) => row.phoneHash));

    const activeWallets = await tx
      .select({ address: farmerPayoutAccounts.stellarAddress })
      .from(farmerPayoutAccounts)
      .innerJoin(farmers, eq(farmerPayoutAccounts.farmerId, farmers.id))
      .where(and(eq(farmers.orgId, orgId), eq(farmerPayoutAccounts.status, "active")));
    const existingWallets = new Set(activeWallets.map((row) => row.address));

    const seenRefs = new Set<string>();
    const seenWallets = new Set<string>();
    const seenPhones = new Set<string>();
    const warnings: string[] = [];
    const inserted: FarmerMasked[] = [];

    for (let i = 0; i < inputs.length; i += 1) {
      const input = inputs[i];
      if (input === undefined) {
        continue;
      }
      const rowNumber = i + 2;
      if (seenRefs.has(input.externalRef) || existingRefs.has(input.externalRef)) {
        throw new ApiProblem(
          409,
          "DUPLICATE_FARMER",
          `CSV row ${rowNumber}: external_ref ${input.externalRef} already exists in this organization.`,
        );
      }
      if (seenWallets.has(input.payoutAddress) || existingWallets.has(input.payoutAddress)) {
        throw new ApiProblem(
          409,
          "DUPLICATE_WALLET",
          `CSV row ${rowNumber}: payout_address is already used in this organization.`,
        );
      }
      const phoneHash = hashPhone(input.phone);
      if (seenPhones.has(phoneHash) || existingPhones.has(phoneHash)) {
        warnings.push(
          `CSV row ${rowNumber}: phone number matches another farmer in this organization.`,
        );
      }
      seenRefs.add(input.externalRef);
      seenWallets.add(input.payoutAddress);
      seenPhones.add(phoneHash);

      const farmerId = newId();
      // Match the stored numeric(…, 6) value so the grid cell and coordinates agree.
      const lat = Number(input.lat.toFixed(6));
      const lon = Number(input.lon.toFixed(6));
      const gridCellId = gridCellForCoordinates(lat, lon);
      await tx.insert(farmers).values({
        id: farmerId,
        orgId,
        externalRef: input.externalRef,
        fullNameEnc: encryptPii(input.fullName),
        phoneEnc: encryptPii(input.phone),
        phoneHash,
        lat: lat.toFixed(6),
        lon: lon.toFixed(6),
        gridCellId,
        status: "active",
      });
      await tx.insert(farmerPayoutAccounts).values({
        id: newId(),
        farmerId,
        stellarAddress: input.payoutAddress,
        provider: input.payoutProvider,
        status: "active",
        verifiedAt: null,
        replacedAt: null,
      });
      await tx.insert(consents).values({
        id: newId(),
        farmerId,
        version: input.consent.version,
        language: input.consent.language,
        capturedBy: member.userId,
        capturedAt: new Date(input.consent.capturedAt),
        method: input.consent.method,
      });

      inserted.push(maskImportedFarmer(farmerId, orgId, input, gridCellId));
    }

    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: member.userId,
      orgId,
      action: "farmers.imported",
      entityType: "organization",
      entityId: orgId,
      metadata: {
        importedCount: inserted.length,
        gridCells: [...new Set(inserted.map((farmer) => farmer.gridCellId))],
      },
    });

    return { importedCount: inserted.length, warnings, farmers: inserted };
  });
}
