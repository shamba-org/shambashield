import { assertMmX100, isDroughtTriggered } from "@shambashield/shared";

export type ProposalDecision = "propose-trigger" | "propose-no-trigger" | "manual-review";

/**
 * Near-threshold margin in mm_x100 (10.00mm). A result this close to the
 * threshold goes to manual review even when both sources agree.
 * PILOT DEFAULT: the risk partner must confirm or replace this value
 * before mainnet.
 */
export const NEAR_THRESHOLD_MARGIN_MM_X100 = 1_000;

/**
 * Compare the primary and check totals against the threshold and policy.
 * Source disagreement or a near-threshold result must go to manual review.
 * Missing days are handled earlier by coverage checks, not here.
 */
export function decideProposal(
  primaryMmX100: number,
  checkMmX100: number,
  thresholdMmX100: number,
): ProposalDecision {
  assertMmX100(primaryMmX100);
  assertMmX100(checkMmX100);
  assertMmX100(thresholdMmX100);
  if (thresholdMmX100 === 0) {
    throw new RangeError("threshold must be positive.");
  }
  const primaryTriggers = isDroughtTriggered(primaryMmX100, thresholdMmX100);
  if (primaryTriggers !== isDroughtTriggered(checkMmX100, thresholdMmX100)) {
    return "manual-review";
  }
  const nearThreshold = (value: number): boolean =>
    Math.abs(value - thresholdMmX100) < NEAR_THRESHOLD_MARGIN_MM_X100;
  if (nearThreshold(primaryMmX100) || nearThreshold(checkMmX100)) {
    return "manual-review";
  }
  return primaryTriggers ? "propose-trigger" : "propose-no-trigger";
}
