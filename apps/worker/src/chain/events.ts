import { gridRefFor, orgRefFor, toUnixSeconds } from "@shambashield/shared";
import type { ParsedContractEvent } from "@shambashield/stellar";
import type { ChainSyncStore } from "./store.ts";

export type EventOutcome = { handled: true; action: string } | { handled: false; reason: string };

export interface EventHandlerDeps {
  store: ChainSyncStore;
  now?: () => Date;
}

/**
 * Apply one chain event to the database idempotently.
 * Chain state is the source of truth for batch state, claims, and pool balance.
 * Unknown references skip with a reason instead of wedging the sync.
 */
export async function handleContractEvent(
  event: ParsedContractEvent,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  switch (event.type) {
    case "batch_created":
      return linkBatch(event, deps);
    case "observation_proposed":
      return recordChallenge(event, deps);
    case "observation_challenged":
      return applyChallenge(event, deps);
    case "batch_finalized":
      return applyFinalized(event, deps);
    case "batch_resolved":
      return applyResolved(event, deps);
    case "claim_paid":
      return confirmClaim(event, deps);
    default:
      // Capital, cooperative, oracle-set, and pause events have no DB
      // mirror yet. Pool accounting reconciles against live RPC reads.
      return { handled: true, action: "ignored" };
  }
}

async function linkBatch(
  event: Extract<ParsedContractEvent, { type: "batch_created" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const candidates = await deps.store.loadUnlinkedBatches();
  const matches = [];
  for (const row of candidates) {
    if (!row.merkleRoot) {
      continue;
    }
    const [orgRef, gridRef] = await Promise.all([
      orgRefFor(row.orgId),
      gridRefFor(row.gridCellId),
    ]);
    if (
      orgRef === event.orgRef &&
      gridRef === event.gridRef &&
      toUnixSeconds(row.evaluationTs) === Number(event.evaluationTs) &&
      row.thresholdMmX100 === event.thresholdMmX100 &&
      row.merkleRoot === event.merkleRoot &&
      row.totalLiabilityStroops === event.liability
    ) {
      matches.push(row);
    }
  }
  if (matches.length !== 1) {
    return { handled: false, reason: matches.length === 0 ? "unknown-batch" : "ambiguous-batch" };
  }
  await deps.store.linkBatchOnchainId(matches[0]!.id, event.batchId);
  return { handled: true, action: "batch-linked" };
}

async function recordChallenge(
  event: Extract<ParsedContractEvent, { type: "observation_proposed" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const batch = await deps.store.loadBatchByOnchainId(event.batchId);
  if (!batch) {
    return { handled: false, reason: "unknown-batch" };
  }
  await deps.store.setProposalChallenge(
    batch.id,
    new Date(Number(event.challengeDeadline) * 1000),
  );
  return { handled: true, action: "proposal-challenge-recorded" };
}

async function applyChallenge(
  event: Extract<ParsedContractEvent, { type: "observation_challenged" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const batch = await deps.store.loadBatchByOnchainId(event.batchId);
  if (!batch) {
    return { handled: false, reason: "unknown-batch" };
  }
  await deps.store.setProposalStatus(batch.id, "challenged");
  await deps.store.setBatchStatus(batch.id, "disputed");
  return { handled: true, action: "batch-disputed" };
}

async function applyFinalized(
  event: Extract<ParsedContractEvent, { type: "batch_finalized" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const batch = await deps.store.loadBatchByOnchainId(event.batchId);
  if (!batch) {
    return { handled: false, reason: "unknown-batch" };
  }
  if (event.status !== "Triggered" && event.status !== "Expired") {
    return { handled: false, reason: "unexpected-status" };
  }
  const outcome = event.status === "Triggered" ? "triggered" : "expired";
  await deps.store.setProposalStatus(batch.id, "finalized");
  await deps.store.setBatchStatus(batch.id, outcome);
  const proposal = await deps.store.loadProposal(batch.id);
  if (proposal) {
    await deps.store.recordResolution({
      batchId: batch.id,
      outcome,
      method: "oracle_finalized",
      evidenceHash: proposal.dataHash,
      txHash: event.txHash,
    });
  }
  return { handled: true, action: "batch-finalized" };
}

async function applyResolved(
  event: Extract<ParsedContractEvent, { type: "batch_resolved" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const batch = await deps.store.loadBatchByOnchainId(event.batchId);
  if (!batch) {
    return { handled: false, reason: "unknown-batch" };
  }
  if (event.status !== "Triggered" && event.status !== "Expired") {
    return { handled: false, reason: "unexpected-status" };
  }
  const outcome = event.status === "Triggered" ? "triggered" : "expired";
  const proposal = await deps.store.loadProposal(batch.id);
  await deps.store.setProposalStatus(batch.id, "finalized");
  await deps.store.setBatchStatus(batch.id, outcome);
  await deps.store.recordResolution({
    batchId: batch.id,
    outcome,
    method: proposal?.status === "challenged" ? "admin_dispute" : "admin_fallback",
    evidenceHash: event.evidenceHash,
    txHash: event.txHash,
  });
  return { handled: true, action: "batch-resolved" };
}

async function confirmClaim(
  event: Extract<ParsedContractEvent, { type: "claim_paid" }>,
  deps: EventHandlerDeps,
): Promise<EventOutcome> {
  const batch = await deps.store.loadBatchByOnchainId(event.batchId);
  if (!batch) {
    return { handled: false, reason: "unknown-batch" };
  }
  const enrollment = await deps.store.findEnrollment(batch.id, event.wallet);
  if (!enrollment) {
    return { handled: false, reason: "unknown-enrollment" };
  }
  const paidAt = event.ledgerClosedAt ? new Date(event.ledgerClosedAt) : (deps.now?.() ?? new Date());
  if (!Number.isFinite(paidAt.getTime())) {
    throw new Error(`claim_paid carries an invalid ledger time for batch ${batch.id}.`);
  }
  await deps.store.confirmClaim({
    enrollmentId: enrollment.id,
    batchId: batch.id,
    wallet: event.wallet,
    amountStroops: event.amount,
    txHash: event.txHash,
    paidAt,
  });
  return { handled: true, action: "claim-confirmed" };
}
