import {
  coverBatches,
  drizzleChainTxStore,
  oracleProposals,
  organizations,
  type Database,
} from "@shambashield/db";
import type { StellarConfig, StellarNetwork, TxServer } from "@shambashield/stellar";
import { rpc } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";
import { writeAuditRecord } from "./audit.ts";
import { requireOpsAccess, requireOrgRole } from "./permissions.ts";
import { prepareUnsignedXdr, submitSignedXdr } from "./tx-builder.ts";

export interface ChallengePrepareResult {
  batchId: string;
  functionName: string;
  unsignedXdr: string;
  network: StellarNetwork;
}

export interface DisputeConfirmResult {
  batchId: string;
  txHash: string;
  ledger: number;
}

async function loadOnchainBatch(
  db: Database,
  batchId: string,
): Promise<typeof coverBatches.$inferSelect & { onchainBatchId: bigint }> {
  const rows = await db
    .select()
    .from(coverBatches)
    .where(eq(coverBatches.id, batchId))
    .limit(1);
  const batch = rows[0];
  if (batch === undefined) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  if (batch.onchainBatchId === null) {
    throw new ApiProblem(
      409,
      "BATCH_NOT_ON_CHAIN",
      "The batch has no on-chain ID yet. Submit it first.",
    );
  }
  return { ...batch, onchainBatchId: batch.onchainBatchId };
}

async function loadChallenger(db: Database, orgId: string): Promise<string> {
  const rows = await db
    .select({ settlementAddress: organizations.settlementAddress })
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  const challenger = rows[0]?.settlementAddress;
  if (!challenger) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  return challenger;
}

async function submitDisputeTx(
  db: Database,
  signedXdr: string,
  stellar: StellarConfig,
  idempotency: { kind: string; idempotencyKey: string; entityId: string },
  submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
) {
  const server = submitServer ?? new rpc.Server(stellar.rpcUrl);
  return submitSignedXdr(signedXdr, {
    server,
    networkPassphrase: stellar.networkPassphrase,
    idempotency: { store: drizzleChainTxStore(db), ...idempotency },
  });
}

/**
 * Prepare the cooperative-signed `challenge_observation` envelope.
 * The challenge window is enforced off-chain for a clear error and
 * on-chain by simulation as the backstop.
 */
export async function prepareChallenge(
  db: Database,
  batchId: string,
  sourcePublicKey: string,
  reasonHash: string,
  actorUserId: string,
  stellar: StellarConfig,
  txServer?: TxServer,
): Promise<ChallengePrepareResult> {
  const batch = await loadOnchainBatch(db, batchId);
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");

  const proposalRows = await db
    .select({ challengeDeadline: oracleProposals.challengeDeadline })
    .from(oracleProposals)
    .where(eq(oracleProposals.batchId, batch.id))
    .limit(1);
  const proposal = proposalRows[0];
  if (proposal === undefined) {
    throw new ApiProblem(409, "NO_PROPOSAL", "The batch has no oracle proposal to challenge.");
  }
  if (proposal.challengeDeadline !== null && proposal.challengeDeadline.getTime() <= Date.now()) {
    throw new ApiProblem(
      409,
      "CHALLENGE_WINDOW_CLOSED",
      "The challenge window for this proposal has closed.",
    );
  }

  const prepared = await prepareUnsignedXdr(
    {
      action: "challenge_observation",
      input: {
        batchId: batch.onchainBatchId,
        challenger: await loadChallenger(db, batch.orgId),
        reasonHash,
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
    action: "batch.challenge_prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { reasonHash, network: stellar.network },
  });
  return { batchId: batch.id, ...prepared, network: stellar.network };
}

/** Submit the wallet-signed `challenge_observation` envelope once. */
export async function confirmChallenge(
  db: Database,
  batchId: string,
  signedXdr: string,
  actorUserId: string,
  stellar: StellarConfig,
  submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
): Promise<DisputeConfirmResult> {
  const batch = await loadOnchainBatch(db, batchId);
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");
  const submitted = await submitDisputeTx(
    db,
    signedXdr,
    stellar,
    {
      kind: "challenge-observation",
      idempotencyKey: `challenge:${batch.id}`,
      entityId: batch.id,
    },
    submitServer,
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.challenge_submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar.network },
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger };
}

/**
 * Prepare the admin-signed `resolve_batch` fallback envelope.
 * Platform-gated: only allow-listed ops admins reach this call.
 */
export async function prepareResolve(
  db: Database,
  batchId: string,
  sourcePublicKey: string,
  triggered: boolean,
  evidenceHash: string,
  actorUserId: string,
  actorEmail: string,
  stellar: StellarConfig,
  opsAdminEmails: readonly string[],
  txServer?: TxServer,
): Promise<ChallengePrepareResult> {
  requireOpsAccess(actorEmail, opsAdminEmails);
  const batch = await loadOnchainBatch(db, batchId);
  if (batch.status === "triggered" || batch.status === "expired") {
    throw new ApiProblem(409, "BATCH_ALREADY_RESOLVED", "The batch already resolved.");
  }

  const prepared = await prepareUnsignedXdr(
    {
      action: "resolve_batch",
      input: { batchId: batch.onchainBatchId, triggered, evidenceHash, sourcePublicKey },
    },
    stellar,
    txServer,
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.resolve_prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { triggered, evidenceHash, network: stellar.network },
  });
  return { batchId: batch.id, ...prepared, network: stellar.network };
}

/** Submit the admin-signed `resolve_batch` envelope once. */
export async function confirmResolve(
  db: Database,
  batchId: string,
  signedXdr: string,
  actorUserId: string,
  actorEmail: string,
  stellar: StellarConfig,
  opsAdminEmails: readonly string[],
  submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">,
): Promise<DisputeConfirmResult> {
  requireOpsAccess(actorEmail, opsAdminEmails);
  const batch = await loadOnchainBatch(db, batchId);
  const submitted = await submitDisputeTx(
    db,
    signedXdr,
    stellar,
    {
      kind: "resolve-batch",
      idempotencyKey: `resolve:${batch.id}`,
      entityId: batch.id,
    },
    submitServer,
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.resolve_submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar.network },
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger };
}
