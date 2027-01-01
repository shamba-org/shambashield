use soroban_sdk::contracterror;

/// Stable contract error codes. Do not renumber a code after deployment.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotInitialized = 1,
    AlreadyInitialized = 2,
    Unauthorized = 3,
    InvalidConfig = 4,
    InvalidSignerCount = 5,
    InvalidThreshold = 6,
    InvalidUsdcDecimals = 7,
    EnrollmentPaused = 8,
    CooperativeNotRegistered = 9,
    InvalidTimeWindow = 10,
    InvalidBatchSize = 11,
    InvalidPayoutAmount = 12,
    InsufficientFreeCapital = 13,
    BatchNotFound = 14,
    InvalidBatchStatus = 15,
    OpenProposalExists = 16,
    ProposalTooEarly = 17,
    ProposalTooLate = 18,
    InvalidOracleSignatures = 19,
    ChallengeWindowClosed = 20,
    InvalidMerkleProof = 21,
    AlreadyClaimed = 22,
    InvalidWallet = 23,
    ArithmeticOverflow = 24,
    InvalidAmount = 25,
    InvalidEvidence = 26,
    ChallengeWindowOpen = 27,
    LiabilityExceeded = 28,
    InvalidBatchUuid = 29,
    NotImplemented = 100,
}
