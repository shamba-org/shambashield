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
  previewLeafBatchId: string;
  network: string;
  proposal: BatchProposal | null;
  resolution: BatchResolution | null;
}

export interface CreateBatchResponse {
  batch: BatchRow;
  previewLeafBatchId: string;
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
  previewLeafBatchId: string;
  payoutStatus: PayoutStatus;
  note: string;
  network: string;
  payouts: PayoutRow[];
}
