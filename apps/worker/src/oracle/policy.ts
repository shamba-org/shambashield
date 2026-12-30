import { NotImplementedError } from "@shambashield/shared";

export type ProposalDecision =
  | "propose-trigger"
  | "propose-no-trigger"
  | "manual-review";

/**
 * Compare the primary and check totals against the threshold and policy.
 * Missing days, source disagreement, or a near-threshold result must go to manual review.
 */
export function decideProposal(
  _primaryMmX100: number,
  _checkMmX100: number,
  _thresholdMmX100: number,
): ProposalDecision {
  throw new NotImplementedError("decideProposal");
}
