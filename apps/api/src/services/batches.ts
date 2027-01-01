import {
  batchResolutions,
  claims,
  consents,
  coverBatches,
  drizzleChainTxStore,
  enrollments,
  farmerPayoutAccounts,
  farmers,
  oracleProposals,
  organizations,
  type Database,
} from "@shambashield/db";
import {
  computeBatchLiability,
  coverBatchSchema,
  gridRefFor,
  orgRefFor,
  toUnixSeconds,
  uuidToLeafHex,
  type BatchInput,
  type CoverBatch,
} from "@shambashield/shared";
import type { StellarConfig, StellarNetwork, TxServer } from "@shambashield/stellar";
import { rpc } from "@stellar/stellar-sdk";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";
import { newId } from "../lib/ids.ts";
import { decryptPii } from "../lib/pii.ts";
import { writeAuditRecord } from "./audit.ts";
import { requireOrgMember, requireOrgRole } from "./permissions.ts";
import { prepareUnsignedXdr, submitSignedXdr } from "./tx-builder.ts";
import {
  buildPayoutTree,
  verifyPayoutProof,
  type PayoutEntry,
} from "./batch-builder.ts";

export interface BatchView extends CoverBatch {
  enrollmentCount: number;
}

export interface CreateBatchResult {
  batch: BatchView;
  network: StellarNetwork;
}

export interface BatchListResult {
  batches: BatchView[];
  network: StellarNetwork;
}

export interface BatchProposalView {
  rainfallMmX100: number;
  dataHash: string;
  observedAt: string;
  status: "proposed" | "challenged" | "finalized" | "failed";
  txHash: string | null;
  proposedAt: string | null;
  challengeDeadline: string | null;
}

export interface BatchResolutionView {
  outcome: "triggered" | "expired";
  method: "oracle_finalized" | "admin_dispute" | "admin_fallback";
  evidenceHash: string;
  txHash: string | null;
  resolvedAt: string;
}

export interface BatchDetailResult {
  batch: BatchView;
  network: StellarNetwork;
  proposal: BatchProposalView | null;
  resolution: BatchResolutionView | null;
}

export type PayoutStatus = "unconfirmed" | "submitted" | "confirmed" | "failed";

export interface PayoutRow {
  enrollmentId: string;
  farmerId: string;
  externalRef: string;
  displayName: string;
  wallet: string;
  amountStroops: string;
  leafIndex: number;
  leafHash: string;
  proof: string[];
  proofValid: boolean;
  payoutStatus: PayoutStatus;
}

export interface BatchPayoutsResult {
  batchId: string;
  batchStatus: CoverBatch["status"];
  onchainBatchId: string | null;
  merkleRoot: string | null;
  payoutStatus: PayoutStatus;
  note: string;
  network: StellarNetwork;
  payouts: PayoutRow[];
}

function serializeBatch(
  row: typeof coverBatches.$inferSelect,
  enrollmentCount: number,
): BatchView {
  const parsed = coverBatchSchema.parse({
    id: row.id,
    orgId: row.orgId,
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    seasonName: row.seasonName,
    gridCellId: row.gridCellId,
    timezone: row.timezone,
    seasonStart: row.seasonStartTs.toISOString(),
    seasonEnd: row.seasonEndTs.toISOString(),
    evaluationAt: row.evaluationTs.toISOString(),
    thresholdMmX100: row.thresholdMmX100,
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    premiumStroops: row.premiumStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    merkleRoot: row.merkleRoot,
    status: row.status,
    txHash: row.txHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
  return { ...parsed, enrollmentCount };
}

async function enrollmentCountFor(db: Database, batchId: string): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(enrollments)
    .where(eq(enrollments.batchId, batchId));
  return Number(rows[0]?.total ?? 0);
}

export async function listBatches(
  db: Database,
  orgId: string,
  network: StellarNetwork,
): Promise<BatchListResult> {
  const rows = await db
    .select()
    .from(coverBatches)
    .where(eq(coverBatches.orgId, orgId))
    .orderBy(desc(coverBatches.createdAt));
  if (rows.length === 0) {
    return { batches: [], network };
  }
  const counts = await db
    .select({ batchId: enrollments.batchId, total: count() })
    .from(enrollments)
    .where(inArray(enrollments.batchId, rows.map((row) => row.id)))
    .groupBy(enrollments.batchId);
  const countMap = new Map(counts.map((item) => [item.batchId, Number(item.total)]));
  return {
    batches: rows.map((row) => serializeBatch(row, countMap.get(row.id) ?? 0)),
    network,
  };
}

export async function getBatch(
  db: Database,
  batchId: string,
  network: StellarNetwork,
  actorUserId: string,
): Promise<BatchDetailResult> {
  const rows = await db
    .select()
    .from(coverBatches)
    .where(eq(coverBatches.id, batchId))
    .limit(1);
  const row = rows[0];
  if (row === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgMember(db, actorUserId, row.orgId);
  const [proposalRows, resolutionRows] = await Promise.all([
    db
      .select()
      .from(oracleProposals)
      .where(eq(oracleProposals.batchId, batchId))
      .limit(1),
    db
      .select()
      .from(batchResolutions)
      .where(eq(batchResolutions.batchId, batchId))
      .limit(1),
  ]);
  const proposal = proposalRows[0];
  const resolution = resolutionRows[0];
  return {
    batch: serializeBatch(row, await enrollmentCountFor(db, batchId)),
    network,
    proposal: proposal
      ? {
          rainfallMmX100: proposal.rainfallMmX100,
          dataHash: proposal.dataHash,
          observedAt: proposal.observedAt.toISOString(),
          status: proposal.status,
          txHash: proposal.txHash,
          proposedAt: proposal.proposedAt?.toISOString() ?? null,
          challengeDeadline: proposal.challengeDeadline?.toISOString() ?? null,
        }
      : null,
    resolution: resolution
      ? {
          outcome: resolution.outcome,
          method: resolution.method,
          evidenceHash: resolution.evidenceHash,
          txHash: resolution.txHash,
          resolvedAt: resolution.createdAt.toISOString(),
        }
      : null,
  };
}

export async function createDraftBatch(
  db: Database,
  input: BatchInput,
  network: StellarNetwork,
  actorUserId: string,
): Promise<CreateBatchResult> {
  const start = new Date(input.seasonStart);
  const end = new Date(input.seasonEnd);
  const evaluation = new Date(input.evaluationAt);
  if (start.getTime() <= Date.now()) {
    throw new ApiProblem(
      400,
      "BATCH_START_PASSED",
      "Season start must be in the future before a batch can start.",
    );
  }
  if (!(start < end && end < evaluation)) {
    throw new ApiProblem(
      400,
      "BATCH_DATES_INVALID",
      "Evaluation date must be after the season end date, and season end must be after season start.",
    );
  }
  const payoutStroops = BigInt(input.payoutAmountStroops);
  const premiumStroops = BigInt(input.premiumStroops);
  const batchId = newId();

  return db.transaction(async (tx) => {
    const orgRows = await tx
      .select({ id: organizations.id, status: organizations.status })
      .from(organizations)
      .where(eq(organizations.id, input.orgId))
      .limit(1);
    const org = orgRows[0];
    if (org === undefined) {
      throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
    }
    if (org.status !== "active") {
      throw new ApiProblem(409, "ORG_NOT_ACTIVE", "Organization is not active.");
    }

    const eligibleRows = await tx
      .select({
        farmerId: farmers.id,
        externalRef: farmers.externalRef,
        wallet: farmerPayoutAccounts.stellarAddress,
      })
      .from(farmers)
      .innerJoin(
        farmerPayoutAccounts,
        and(
          eq(farmerPayoutAccounts.farmerId, farmers.id),
          eq(farmerPayoutAccounts.status, "active"),
        ),
      )
      .where(
        and(
          eq(farmers.orgId, input.orgId),
          eq(farmers.gridCellId, input.gridCellId),
          eq(farmers.status, "active"),
        ),
      )
      .orderBy(asc(farmers.externalRef), asc(farmers.id));

    const consentRows =
      eligibleRows.length === 0
        ? []
        : await tx
            .select({ farmerId: consents.farmerId })
            .from(consents)
            .where(
              inArray(
                consents.farmerId,
                eligibleRows.map((row) => row.farmerId),
              ),
            );
    const consentIds = new Set(consentRows.map((row) => row.farmerId));
    const eligible = eligibleRows.filter((row) => consentIds.has(row.farmerId));
    if (eligible.length === 0) {
      throw new ApiProblem(
        400,
        "NO_ELIGIBLE_FARMERS",
        "No active farmers with consent and an active payout wallet are in this grid cell.",
      );
    }

    const entries: PayoutEntry[] = eligible.map((row) => ({
      farmerId: row.farmerId,
      wallet: row.wallet,
      payoutAmountStroops: payoutStroops,
    }));
    let tree;
    try {
      tree = await buildPayoutTree(batchId, entries);
    } catch (error) {
      throw new ApiProblem(
        400,
        "PAYOUT_TREE_INVALID",
        error instanceof Error ? error.message : "Payout list is invalid.",
      );
    }
    const liability = computeBatchLiability(payoutStroops, entries.length);

    const insertedRows = await tx
      .insert(coverBatches)
      .values({
        id: batchId,
        orgId: input.orgId,
        onchainBatchId: null,
        seasonName: input.seasonName,
        gridCellId: input.gridCellId,
        timezone: input.timezone,
        seasonStartTs: start,
        seasonEndTs: end,
        evaluationTs: evaluation,
        thresholdMmX100: input.thresholdMmX100,
        payoutAmountStroops: payoutStroops,
        premiumStroops,
        totalLiabilityStroops: liability,
        merkleRoot: tree.root,
        status: "draft",
        txHash: null,
      })
      .returning();
    const inserted = insertedRows[0];
    if (inserted === undefined) {
      throw new Error("Batch insert did not return a row.");
    }

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry === undefined) {
        continue;
      }
      const leafHash = tree.leaves.get(entry.farmerId);
      const proof = tree.proofs.get(entry.farmerId);
      if (leafHash === undefined || proof === undefined) {
        throw new Error("Payout tree is missing a leaf proof.");
      }
      await tx.insert(enrollments).values({
        id: newId(),
        batchId,
        farmerId: entry.farmerId,
        payoutAddress: entry.wallet,
        leafHash,
        leafIndex: i,
        merkleProof: proof,
        status: "enrolled",
      });
    }

    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId: input.orgId,
      action: "batch.created",
      entityType: "cover_batch",
      entityId: batchId,
      metadata: {
        enrollmentCount: entries.length,
        gridCellId: input.gridCellId,
        totalLiabilityStroops: liability.toString(),
        merkleRoot: tree.root,
        network,
        chainStatus: "local_draft_only",
      },
    });

    return {
      batch: serializeBatch(inserted, entries.length),
      network,
    };
  });
}

export interface DiscardBatchResult {
  batchId: string;
  discarded: true;
  network: StellarNetwork;
}

/**
 * Delete a local draft batch and its enrollments. Registered batches are
 * immutable history and are always refused, even for an org admin.
 */
export async function discardDraftBatch(
  db: Database,
  batchId: string,
  network: StellarNetwork,
  actorUserId: string,
): Promise<DiscardBatchResult> {
  const initialRows = await db
    .select({ orgId: coverBatches.orgId })
    .from(coverBatches)
    .where(eq(coverBatches.id, batchId))
    .limit(1);
  const initial = initialRows[0];
  if (initial === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgRole(db, actorUserId, initial.orgId, "org_admin");

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(coverBatches)
      .where(eq(coverBatches.id, batchId))
      .limit(1)
      .for("update");
    const batch = rows[0];
    if (batch === undefined) {
      throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
    }
    if (
      batch.status !== "draft" ||
      batch.onchainBatchId !== null ||
      batch.txHash !== null
    ) {
      throw new ApiProblem(
        409,
        "BATCH_NOT_DRAFT",
        "Only a local draft batch can be discarded. Registered batches stay on record.",
        {
          status: batch.status,
          onchainBatchId: batch.onchainBatchId === null ? null : batch.onchainBatchId.toString(),
          txHash: batch.txHash,
        },
      );
    }
    const enrollmentCount = await enrollmentCountFor(tx, batch.id);
    await tx.delete(enrollments).where(eq(enrollments.batchId, batch.id));
    const deleted = await tx
      .delete(coverBatches)
      .where(
        and(
          eq(coverBatches.id, batch.id),
          eq(coverBatches.status, "draft"),
          isNull(coverBatches.onchainBatchId),
          isNull(coverBatches.txHash),
        ),
      )
      .returning({ id: coverBatches.id });
    if (deleted.length === 0) {
      throw new ApiProblem(409, "BATCH_NOT_DRAFT", "The draft batch changed before it could be discarded.");
    }
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId: batch.orgId,
      action: "batch.discarded",
      entityType: "cover_batch",
      entityId: batch.id,
      metadata: {
        seasonName: batch.seasonName,
        gridCellId: batch.gridCellId,
        enrollmentCount,
        network,
        chainStatus: "local_draft_only",
      },
    });
    return { batchId: batch.id, discarded: true, network };
  });
}
export async function getBatchPayouts(
  db: Database,
  batchId: string,
  network: StellarNetwork,
  actorUserId: string,
): Promise<BatchPayoutsResult> {
  const batchRows = await db
    .select()
    .from(coverBatches)
    .where(eq(coverBatches.id, batchId))
    .limit(1);
  const batch = batchRows[0];
  if (batch === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");

  const rows = await db
    .select({
      enrollmentId: enrollments.id,
      farmerId: farmers.id,
      externalRef: farmers.externalRef,
      fullNameEnc: farmers.fullNameEnc,
      wallet: enrollments.payoutAddress,
      leafHash: enrollments.leafHash,
      leafIndex: enrollments.leafIndex,
      proof: enrollments.merkleProof,
      claimStatus: claims.status,
    })
    .from(enrollments)
    .innerJoin(farmers, eq(enrollments.farmerId, farmers.id))
    .leftJoin(claims, eq(claims.enrollmentId, enrollments.id))
    .where(eq(enrollments.batchId, batchId))
    .orderBy(asc(enrollments.leafIndex));

  const payouts: PayoutRow[] = [];
  for (const row of rows) {
    const proofValid =
      batch.merkleRoot !== null &&
      (await verifyPayoutProof({
        batchId: batch.id,
        wallet: row.wallet,
        payoutAmountStroops: batch.payoutAmountStroops,
        leafHash: row.leafHash,
        proof: row.proof,
        root: batch.merkleRoot,
      }));
    payouts.push({
      enrollmentId: row.enrollmentId,
      farmerId: row.farmerId,
      externalRef: row.externalRef,
      displayName: decryptPii(row.fullNameEnc),
      wallet: row.wallet,
      amountStroops: batch.payoutAmountStroops.toString(),
      leafIndex: row.leafIndex,
      leafHash: row.leafHash,
      proof: row.proof,
      proofValid,
      payoutStatus: claimToPayoutStatus(row.claimStatus),
    });
  }

  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "payouts.viewed",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { payoutCount: payouts.length },
  });

  const statuses = payouts.map((payout) => payout.payoutStatus);
  const payoutStatus: PayoutStatus =
    statuses.length > 0 && statuses.every((status) => status === "confirmed")
      ? "confirmed"
      : statuses.includes("submitted")
        ? "submitted"
        : statuses.includes("failed")
          ? "failed"
          : "unconfirmed";
  return {
    batchId: batch.id,
    batchStatus: batch.status,
    onchainBatchId: batch.onchainBatchId === null ? null : batch.onchainBatchId.toString(),
    merkleRoot: batch.merkleRoot,
    payoutStatus,
    note:
      batch.onchainBatchId === null
        ? "Local preview only. This batch is not active on Testnet. No payout is confirmed."
        : "Registered on Testnet. Claim states update as the keeper submits and chain events confirm.",
    network,
    payouts,
  };
}

function claimToPayoutStatus(
  claimStatus: "pending" | "submitted" | "confirmed" | "failed" | null,
): PayoutStatus {
  if (claimStatus === "confirmed" || claimStatus === "submitted" || claimStatus === "failed") {
    return claimStatus;
  }
  return "unconfirmed";
}

export interface PrepareBatchResult {
  batchId: string;
  functionName: string;
  unsignedXdr: string;
  network: StellarNetwork;
}

export interface ConfirmBatchResult {
  batchId: string;
  txHash: string;
  ledger: number;
  status: "pending_chain";
}

async function loadSubmittableBatch(
  db: Database,
  batchId: string,
  actorUserId: string,
): Promise<typeof coverBatches.$inferSelect & { merkleRoot: string }> {
  const rows = await db
    .select()
    .from(coverBatches)
    .where(eq(coverBatches.id, batchId))
    .limit(1);
  const batch = rows[0];
  if (batch === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");
  if (batch.status !== "draft" || batch.onchainBatchId !== null) {
    throw new ApiProblem(
      409,
      "BATCH_ALREADY_SUBMITTED",
      "Only a draft batch without an on-chain ID can be submitted.",
      { status: batch.status, txHash: batch.txHash },
    );
  }
  if (batch.merkleRoot === null) {
    throw new ApiProblem(409, "BATCH_NOT_READY", "The batch has no Merkle root yet.");
  }
  return { ...batch, merkleRoot: batch.merkleRoot };
}

/**
 * Prepare the cooperative-signed `create_batch` envelope. Read-only:
 * the batch stays a draft until the wallet-signed confirm lands.
 */
export async function prepareBatch(
  db: Database,
  batchId: string,
  sourcePublicKey: string,
  actorUserId: string,
  stellar: StellarConfig,
  txServer?: TxServer,
): Promise<PrepareBatchResult> {
  const batch = await loadSubmittableBatch(db, batchId, actorUserId);
  const orgRows = await db
    .select({ settlementAddress: organizations.settlementAddress })
    .from(organizations)
    .where(eq(organizations.id, batch.orgId))
    .limit(1);
  const challenger = orgRows[0]?.settlementAddress;
  if (!challenger) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  const [orgRef, gridRef] = await Promise.all([
    orgRefFor(batch.orgId),
    gridRefFor(batch.gridCellId),
  ]);
  const prepared = await prepareUnsignedXdr(
    {
      action: "create_batch",
      input: {
        orgRef,
        gridRef,
        challenger,
        batchUuid: uuidToLeafHex(batch.id),
        seasonStartTs: BigInt(toUnixSeconds(batch.seasonStartTs)),
        seasonEndTs: BigInt(toUnixSeconds(batch.seasonEndTs)),
        evaluationTs: BigInt(toUnixSeconds(batch.evaluationTs)),
        thresholdMmX100: batch.thresholdMmX100,
        payoutAmountStroops: batch.payoutAmountStroops,
        enrollmentCount: await enrollmentCountFor(db, batch.id),
        merkleRoot: batch.merkleRoot,
        premiumStroops: batch.premiumStroops,
        sourcePublicKey,
      },
    },
    stellar,
    txServer,
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { sourcePublicKey, network: stellar.network },
  });
  return { batchId: batch.id, ...prepared, network: stellar.network };
}

/**
 * Submit the wallet-signed `create_batch` envelope once. The status
 * flip is conditional on still being a draft, so a concurrent
 * confirm wins once and the loser reports instead of overwriting.
 */
export async function confirmBatch(
  db: Database,
  batchId: string,
  signedXdr: string,
  actorUserId: string,
  stellar: StellarConfig,
  submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
): Promise<ConfirmBatchResult> {
  const batch = await loadSubmittableBatch(db, batchId, actorUserId);
  const server = submitServer ?? new rpc.Server(stellar.rpcUrl);
  const submitted = await submitSignedXdr(signedXdr, {
    server,
    networkPassphrase: stellar.networkPassphrase,
    idempotency: {
      store: drizzleChainTxStore(db),
      kind: "batch-register",
      idempotencyKey: `batch-register:${batch.id}`,
      entityId: batch.id,
    },
  });
  const updated = await db
    .update(coverBatches)
    .set({ status: "pending_chain", txHash: submitted.hash, updatedAt: new Date() })
    .where(and(eq(coverBatches.id, batch.id), eq(coverBatches.status, "draft")))
    .returning({ txHash: coverBatches.txHash });
  if (updated.length === 0) {
    throw new ApiProblem(
      409,
      "BATCH_ALREADY_SUBMITTED",
      "Another confirm won first. The extra envelope hash is kept for reconciliation.",
      { txHash: submitted.hash },
    );
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar.network },
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger, status: "pending_chain" };
}
