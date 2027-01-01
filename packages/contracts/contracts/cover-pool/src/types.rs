use soroban_sdk::{contracttype, Address, BytesN, Vec};

pub const USDC_DECIMALS: u32 = 7;
pub const MAX_BATCH_SIZE: u32 = 2_000;
pub const MAX_PROOF_DEPTH: u32 = 32;
pub const ORACLE_SIGNER_COUNT: u32 = 3;
pub const ORACLE_THRESHOLD: u32 = 2;
pub const CHALLENGE_WINDOW_SECS: u64 = 48 * 60 * 60;
/// Bounds for the challenge window init parameter. Proofs use a short
/// window; production deployments use the policy value above.
pub const MIN_CHALLENGE_WINDOW_SECS: u64 = 60;
pub const MAX_CHALLENGE_WINDOW_SECS: u64 = 30 * 24 * 60 * 60;
pub const MANUAL_FALLBACK_GRACE_SECS: u64 = 7 * 24 * 60 * 60;

/// Contract configuration. Stored in instance storage.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub capital_provider: Address,
    pub pause_guardian: Address,
    pub risk_challenger: Address,
    pub usdc: Address,
    pub oracle_signers: Vec<BytesN<32>>,
    pub oracle_threshold: u32,
    pub challenge_window_secs: u64,
    pub manual_grace_secs: u64,
    pub enrollment_paused: bool,
    pub open_proposals: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum BatchStatus {
    Active,
    Proposed,
    Disputed,
    Triggered,
    Expired,
}

/// One cover batch. Stored in persistent storage keyed by `batch_id`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Batch {
    pub org_ref: BytesN<32>,
    pub grid_ref: BytesN<32>,
    pub challenger: Address,
    pub batch_uuid: BytesN<32>,
    pub season_start_ts: u64,
    pub season_end_ts: u64,
    pub evaluation_ts: u64,
    pub threshold_mm_x100: u32,
    pub payout_amount: i128,
    pub enrollment_count: u32,
    pub merkle_root: BytesN<32>,
    pub liability: i128,
    pub status: BatchStatus,
    pub proposed_rainfall_mm_x100: Option<u32>,
    pub proposed_data_hash: Option<BytesN<32>>,
    pub proposed_at: Option<u64>,
    pub challenge_deadline: Option<u64>,
    pub resolved_at: Option<u64>,
    pub paid_amount: i128,
}

/// One oracle signature. The signer key must be in the configured signer set.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleSignature {
    pub signer: BytesN<32>,
    pub signature: BytesN<64>,
}

/// Storage keys. Config and pool counters are instance storage; the rest are
/// persistent storage.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    ReservedLiability,
    NextBatchId,
    Cooperative(Address),
    Batch(u64),
    Claimed(BytesN<32>),
}
