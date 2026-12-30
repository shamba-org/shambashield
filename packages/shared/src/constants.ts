/**
 * Protocol constants shared by docs, TypeScript, and the CoverPool contract.
 * Change these only with an architecture decision record.
 */
export const USDC_DECIMALS = 7;
export const STROOPS_PER_USDC = 10_000_000n;

/** Rainfall uses integer hundredths of a millimeter. */
export const MM_X100_PER_MM = 100;

export const MAX_BATCH_SIZE = 2_000;
export const MAX_PROOF_DEPTH = 32;

export const ORACLE_SIGNER_COUNT = 3;
export const ORACLE_THRESHOLD = 2;

export const CHALLENGE_WINDOW_SECS = 48 * 60 * 60;
export const MANUAL_FALLBACK_GRACE_SECS = 7 * 24 * 60 * 60;

export const MERKLE_LEAF_DOMAIN = "SHAMBA_LEAF_V1";
export const ORACLE_OBSERVATION_DOMAIN = "SHAMBA_OBS_V1";
