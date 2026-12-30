/**
 * TypeScript mirror of CoverPool contract data.
 * Regenerate or update this file when the contract types change.
 */
export type OnChainBatchStatus =
  | "Active"
  | "Proposed"
  | "Disputed"
  | "Triggered"
  | "Expired";

export interface OnChainConfig {
  admin: string;
  capitalProvider: string;
  pauseGuardian: string;
  riskChallenger: string;
  usdc: string;
  oracleSigners: readonly string[];
  oracleThreshold: number;
  challengeWindowSecs: bigint;
  manualGraceSecs: bigint;
  enrollmentPaused: boolean;
  openProposals: number;
}

export interface OnChainBatch {
  orgRef: string;
  gridRef: string;
  challenger: string;
  seasonStartTs: bigint;
  seasonEndTs: bigint;
  evaluationTs: bigint;
  thresholdMmX100: number;
  payoutAmount: bigint;
  enrollmentCount: number;
  merkleRoot: string;
  liability: bigint;
  status: OnChainBatchStatus;
  proposedRainfallMmX100: number | null;
  proposedDataHash: string | null;
  proposedAt: bigint | null;
  challengeDeadline: bigint | null;
  resolvedAt: bigint | null;
  paidAmount: bigint;
}
