use soroban_sdk::{contracttype, Address, BytesN};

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

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchCreated {
    pub batch_id: u64,
    pub org_ref: BytesN<32>,
    pub grid_ref: BytesN<32>,
    pub liability: i128,
    pub merkle_root: BytesN<32>,
    pub evaluation_ts: u64,
    pub threshold_mm_x100: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CapitalMoved {
    pub amount: i128,
    pub free_capital: i128,
    pub to: Option<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CooperativeSet {
    pub address: Address,
    pub org_ref: BytesN<32>,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservationProposed {
    pub batch_id: u64,
    pub rainfall_mm_x100: u32,
    pub data_hash: BytesN<32>,
    pub challenge_deadline: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ObservationChallenged {
    pub batch_id: u64,
    pub reason_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchFinalized {
    pub batch_id: u64,
    pub triggered: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BatchResolved {
    pub batch_id: u64,
    pub triggered: bool,
    pub evidence_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimPaid {
    pub batch_id: u64,
    pub wallet: Address,
    pub amount: i128,
    pub leaf_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleRotated {
    pub signer_count: u32,
    pub threshold: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PauseChanged {
    pub enrollment_paused: bool,
}
