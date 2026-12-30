import { randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import {
  claims,
  coverBatches,
  enrollments,
  farmers,
  organizations,
  type Database,
} from "@shambashield/db";

/** Shared Postgres fixtures for worker integration tests. Not a test file. */

export const FIXTURE_WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

export interface ClaimFixture {
  orgId: string;
  batchId: string;
  enrollmentId: string;
  claimId: string;
}

export async function seedClaimFixture(
  db: Database,
  overrides: {
    phoneHash?: string;
    batchStatus?: "draft" | "triggered";
    claimStatus?: "pending" | "submitted" | "confirmed" | "failed";
    amountStroops?: bigint;
  } = {},
): Promise<ClaimFixture> {
  const orgId = randomUUID();
  const farmerId = randomUUID();
  const batchId = randomUUID();
  const enrollmentId = randomUUID();
  const claimId = randomUUID();
  await db.insert(organizations).values({
    id: orgId,
    name: `coop-${orgId.slice(0, 8)}`,
    country: "KE",
    region: "Rift",
    settlementAddress: Keypair.random().publicKey(),
  });
  await db.insert(farmers).values({
    id: farmerId,
    orgId,
    externalRef: `ext-${farmerId.slice(0, 8)}`,
    fullNameEnc: "enc-name",
    phoneEnc: "enc-phone",
    phoneHash: overrides.phoneHash ?? `ph-${randomUUID()}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
  });
  await db.insert(coverBatches).values({
    id: batchId,
    orgId,
    seasonName: "long-rains-2026",
    gridCellId: "cell-001",
    timezone: "Africa/Nairobi",
    seasonStartTs: new Date("2026-03-01T00:00:00Z"),
    seasonEndTs: new Date("2026-05-31T00:00:00Z"),
    evaluationTs: new Date("2026-06-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    payoutAmountStroops: 25_0000000n,
    premiumStroops: 1_0000000n,
    totalLiabilityStroops: 25_0000000n,
    status: overrides.batchStatus ?? "triggered",
  });
  await db.insert(enrollments).values({
    id: enrollmentId,
    batchId,
    farmerId,
    payoutAddress: FIXTURE_WALLET,
    leafHash: "77".repeat(32),
    leafIndex: 0,
    merkleProof: [],
  });
  await db.insert(claims).values({
    id: claimId,
    batchId,
    enrollmentId,
    wallet: FIXTURE_WALLET,
    amountStroops: overrides.amountStroops ?? 25_0000000n,
    status: overrides.claimStatus ?? "confirmed",
  });
  return { orgId, batchId, enrollmentId, claimId };
}
