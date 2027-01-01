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

export interface FarmerRow {
  id: string;
  orgId: string;
  externalRef: string;
  displayName: string;
  maskedPhone: string;
  gridCellId: string;
  payoutAddress: string;
  payoutProvider: string;
  status: "active" | "inactive";
}

export interface FarmerImportResponse {
  importedCount: number;
  warnings: string[];
  farmers: FarmerRow[];
}

export interface BatchRow {
  id: string;
  orgId: string;
  onchainBatchId: string | null;
  seasonName: string;
  gridCellId: string;
  timezone: string;
  seasonStart: string;
  seasonEnd: string;
  evaluationAt: string;
  thresholdMmX100: number;
  payoutAmountStroops: string;
  premiumStroops: string;
  totalLiabilityStroops: string;
  merkleRoot: string | null;
  status: string;
  txHash: string | null;
  createdAt: string;
  updatedAt: string;
  enrollmentCount: number;
}

export interface BatchProposal {
  rainfallMmX100: number;
  dataHash: string;
  observedAt: string;
  status: "proposed" | "challenged" | "finalized" | "failed";
  txHash: string | null;
  proposedAt: string | null;
  challengeDeadline: string | null;
}

export interface BatchResolution {
  outcome: "triggered" | "expired";
  method: "oracle_finalized" | "admin_dispute" | "admin_fallback";
  evidenceHash: string;
  txHash: string | null;
  resolvedAt: string;
}

export interface BatchDetailResponse {
  batch: BatchRow;
  network: string;
  proposal: BatchProposal | null;
  resolution: BatchResolution | null;
}

export interface CreateBatchResponse {
  batch: BatchRow;
  network: string;
}

export interface DiscardBatchResponse {
  batchId: string;
  discarded: true;
  network: string;
}

export interface OpsHealthResponse {
  network: string;
  chain: {
    configured: boolean;
    poolBalance: string | null;
    reservedLiability: string | null;
    freeCapital: string | null;
    usdcFrozen: boolean | null;
    nextBatchId: string | null;
    openProposals: number | null;
    enrollmentPaused: boolean | null;
  };
  sync: {
    lastLedger: string;
    lastEventCursor: string | null;
    updatedAt: string | null;
  } | null;
  queues: {
    pendingClaims: number;
    failedClaims: number;
    pendingCashouts: number;
    openExceptions: number;
    openBatches: number;
  };
}

export interface OpsExceptionsResponse {
  enrollments: Array<{ enrollmentId: string; batchId: string; wallet: string }>;
  claims: Array<{
    claimId: string;
    batchId: string;
    failureCode: string | null;
    attempts: number;
  }>;
  cashouts: Array<{ claimId: string; provider: string; failureCode: string | null }>;
}

export interface OpsReconciliationResponse {
  snapshots: Array<{
    date: string;
    chainBalance: string;
    chainReserved: string;
    dbPaid: string;
    dbPending: string;
    difference: string;
    status: "matched" | "difference";
  }>;
  alerts: Array<{
    code: string;
    severity: "info" | "warning" | "critical";
    entityId: string | null;
    sentAt: string;
  }>;
}

export interface PublicSummaryResponse {
  batches: { total: number; byStatus: Record<string, number> };
  farmersCovered: number;
  totalPaidStroops: string;
  totalLiabilityStroops: string;
  network: string;
}

export interface PublicBatchRow {
  id: string;
  seasonName: string;
  status: string;
  enrollmentCount: number;
  payoutAmountStroops: string;
  totalLiabilityStroops: string;
  evaluationAt: string;
  onchainBatchId: string | null;
  merkleRoot: string | null;
}

export interface PublicProposalRow {
  rainfallMmX100: number;
  observedAt: string;
  status: string;
  txHash: string | null;
  challengeDeadline: string | null;
}

export interface PublicResolutionRow {
  outcome: string;
  method: string;
  evidenceHash: string | null;
  txHash: string | null;
  resolvedAt: string;
}

export interface PublicBatchDetailRow extends PublicBatchRow {
  thresholdMmX100: number;
  proposal: PublicProposalRow | null;
  resolution: PublicResolutionRow | null;
}

export interface PublicBatchesResponse {
  batches: PublicBatchRow[];
  network: string;
}

export interface BatchListResponse {
  batches: BatchRow[];
  network: string;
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

export interface BatchPayoutsResponse {
  batchId: string;
  batchStatus: string;
  onchainBatchId: string | null;
  merkleRoot: string | null;
  payoutStatus: PayoutStatus;
  note: string;
  network: string;
  payouts: PayoutRow[];
}
