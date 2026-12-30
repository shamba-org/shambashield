use crate::types::BatchStatus;
use soroban_sdk::{contractevent, Address, BytesN};

/// Event topic names. Keep these stable. Payloads contain no PII.
pub mod topics {
    pub const BATCH_CREATED: &str = "batch_created";
    pub const CAPITAL_DEPOSITED: &str = "capital_deposited";
    pub const CAPITAL_WITHDRAWN: &str = "capital_withdrawn";
    pub const COOPERATIVE_SET: &str = "cooperative_set";
    pub const OBSERVATION_PROPOSED: &str = "observation_proposed";
    pub const OBSERVATION_CHALLENGED: &str = "observation_challenged";
    pub const BATCH_FINALIZED: &str = "batch_finalized";
    pub const BATCH_RESOLVED: &str = "batch_resolved";
    pub const CLAIM_PAID: &str = "claim_paid";
    pub const ORACLE_ROTATED: &str = "oracle_rotated";
    pub const PAUSE_CHANGED: &str = "pause_changed";
}

/// Version topic for every event. Bump only with an event schema change.
pub const EVENT_VERSION: u32 = 1;

#[contractevent(topics = ["batch_created"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchCreated {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub org_ref: BytesN<32>,
    pub grid_ref: BytesN<32>,
    pub liability: i128,
    pub merkle_root: BytesN<32>,
    pub evaluation_ts: u64,
    pub threshold_mm_x100: u32,
}

#[contractevent(topics = ["capital_deposited"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CapitalDeposited {
    #[topic]
    pub version: u32,
    pub amount: i128,
    pub free_capital: i128,
}

#[contractevent(topics = ["capital_withdrawn"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CapitalWithdrawn {
    #[topic]
    pub version: u32,
    pub amount: i128,
    pub to: Address,
    pub free_capital: i128,
}

#[contractevent(topics = ["cooperative_set"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CooperativeSet {
    #[topic]
    pub version: u32,
    pub address: Address,
    pub org_ref: BytesN<32>,
    pub active: bool,
}

#[contractevent(topics = ["observation_proposed"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservationProposed {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub rainfall_mm_x100: u32,
    pub data_hash: BytesN<32>,
    pub challenge_deadline: u64,
}

#[contractevent(topics = ["observation_challenged"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservationChallenged {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub reason_hash: BytesN<32>,
}

#[contractevent(topics = ["batch_finalized"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchFinalized {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub status: BatchStatus,
}

#[contractevent(topics = ["batch_resolved"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchResolved {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub status: BatchStatus,
    pub evidence_hash: BytesN<32>,
}

#[contractevent(topics = ["claim_paid"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimPaid {
    #[topic]
    pub version: u32,
    pub batch_id: u64,
    pub wallet: Address,
    pub amount: i128,
    pub leaf_hash: BytesN<32>,
}

#[contractevent(topics = ["oracle_rotated"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleRotated {
    #[topic]
    pub version: u32,
    pub signer_count: u32,
    pub threshold: u32,
}

#[contractevent(topics = ["pause_changed"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PauseChanged {
    #[topic]
    pub version: u32,
    pub enrollment_paused: bool,
}
