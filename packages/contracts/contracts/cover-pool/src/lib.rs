#![no_std]

//! CoverPool: immutable drought cover pool for one season and one asset.
//!
//! One contract holds USDC, reserves batch liability, records oracle proposals
//! and challenges, and pays Merkle-proven claims. The contract has no upgrade
//! function. See `ARCHITECTURE.md`.

#[cfg(test)]
extern crate std;

pub mod errors;
pub mod events;
pub mod merkle;
pub mod oracle;
pub mod pool;
pub mod types;

#[cfg(test)]
mod test;

use crate::errors::Error;
use crate::events::*;
use crate::merkle::{hash_leaf, verify_proof, wallet_bytes};
use crate::oracle::{observation_payload, verify_signatures};
use crate::pool::{covers_liability, free_capital, is_triggered, liability};
use crate::types::{
    Batch, BatchStatus, Config, DataKey, OracleSignature, MANUAL_FALLBACK_GRACE_SECS,
    MAX_CHALLENGE_WINDOW_SECS, MIN_CHALLENGE_WINDOW_SECS, ORACLE_SIGNER_COUNT, ORACLE_THRESHOLD,
    USDC_DECIMALS,
};
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::token::TokenClient;
use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Vec};

/// About 5 seconds per ledger. Persistent entries extend to 120 days and are
/// extended again after 30 days. This covers claims that stay open.
const LEDGERS_PER_DAY: u32 = 17_280;
const PERSISTENT_TTL_THRESHOLD: u32 = 30 * LEDGERS_PER_DAY;
const PERSISTENT_TTL_EXTEND: u32 = 120 * LEDGERS_PER_DAY;
const INSTANCE_TTL_THRESHOLD: u32 = 30 * LEDGERS_PER_DAY;
const INSTANCE_TTL_EXTEND: u32 = 120 * LEDGERS_PER_DAY;

fn zero_bytes(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &[0u8; 32])
}

fn extend_instance_ttl(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

fn load_config(env: &Env) -> Result<Config, Error> {
    let config: Config = env
        .storage()
        .instance()
        .get(&DataKey::Config)
        .ok_or(Error::NotInitialized)?;
    extend_instance_ttl(env);
    Ok(config)
}

fn store_config(env: &Env, config: &Config) {
    env.storage().instance().set(&DataKey::Config, config);
    extend_instance_ttl(env);
}

fn load_reserved(env: &Env) -> Result<i128, Error> {
    let reserved: i128 = env
        .storage()
        .instance()
        .get(&DataKey::ReservedLiability)
        .ok_or(Error::NotInitialized)?;
    extend_instance_ttl(env);
    Ok(reserved)
}

fn store_reserved(env: &Env, reserved: i128) {
    env.storage()
        .instance()
        .set(&DataKey::ReservedLiability, &reserved);
    extend_instance_ttl(env);
}

fn load_next_batch_id(env: &Env) -> Result<u64, Error> {
    let next_id: u64 = env
        .storage()
        .instance()
        .get(&DataKey::NextBatchId)
        .ok_or(Error::NotInitialized)?;
    extend_instance_ttl(env);
    Ok(next_id)
}

fn store_next_batch_id(env: &Env, next_id: u64) {
    env.storage()
        .instance()
        .set(&DataKey::NextBatchId, &next_id);
    extend_instance_ttl(env);
}

fn load_cooperative(env: &Env, address: &Address) -> Option<BytesN<32>> {
    let key = DataKey::Cooperative(address.clone());
    let org_ref: Option<BytesN<32>> = env.storage().persistent().get(&key);
    if org_ref.is_some() {
        env.storage().persistent().extend_ttl(
            &key,
            PERSISTENT_TTL_THRESHOLD,
            PERSISTENT_TTL_EXTEND,
        );
    }
    org_ref
}

fn store_cooperative(env: &Env, address: &Address, org_ref: &BytesN<32>) {
    let key = DataKey::Cooperative(address.clone());
    env.storage().persistent().set(&key, org_ref);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn remove_cooperative(env: &Env, address: &Address) {
    env.storage()
        .persistent()
        .remove(&DataKey::Cooperative(address.clone()));
}

fn load_batch(env: &Env, batch_id: u64) -> Result<Batch, Error> {
    let key = DataKey::Batch(batch_id);
    let batch: Batch = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(Error::BatchNotFound)?;
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
    Ok(batch)
}

fn store_batch(env: &Env, batch_id: u64, batch: &Batch) {
    let key = DataKey::Batch(batch_id);
    env.storage().persistent().set(&key, batch);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn validate_oracle_config(
    env: &Env,
    signers: &Vec<BytesN<32>>,
    threshold: u32,
) -> Result<(), Error> {
    if signers.len() != ORACLE_SIGNER_COUNT {
        return Err(Error::InvalidSignerCount);
    }
    if threshold != ORACLE_THRESHOLD {
        return Err(Error::InvalidThreshold);
    }
    let zero = zero_bytes(env);
    for i in 0..signers.len() {
        let key = signers.get(i).ok_or(Error::InvalidSignerCount)?;
        if key == zero {
            return Err(Error::InvalidConfig);
        }
        for j in 0..i {
            let other = signers.get(j).ok_or(Error::InvalidSignerCount)?;
            if other == key {
                return Err(Error::InvalidConfig);
            }
        }
    }
    Ok(())
}

fn contract_id_bytes(env: &Env) -> Result<BytesN<32>, Error> {
    match env.current_contract_address().to_payload() {
        Some(AddressPayload::ContractIdHash(bytes)) => Ok(bytes),
        _ => Err(Error::InvalidConfig),
    }
}

pub(crate) fn validate_config(env: &Env, config: &Config) -> Result<(), Error> {
    validate_oracle_config(env, &config.oracle_signers, config.oracle_threshold)?;
    if config.challenge_window_secs < MIN_CHALLENGE_WINDOW_SECS
        || config.challenge_window_secs > MAX_CHALLENGE_WINDOW_SECS
        || config.manual_grace_secs != MANUAL_FALLBACK_GRACE_SECS
        || config.open_proposals != 0
        || config.enrollment_paused
    {
        return Err(Error::InvalidConfig);
    }
    let decimals = TokenClient::new(env, &config.usdc).decimals();
    if decimals != USDC_DECIMALS {
        return Err(Error::InvalidUsdcDecimals);
    }
    Ok(())
}

#[contract]
pub struct CoverPool;

#[contractimpl]
impl CoverPool {
    /// Deployment and initialization are one atomic operation. The admin
    /// must authorize the deploy transaction's constructor call.
    pub fn __constructor(env: Env, config: Config) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        config.admin.require_auth();
        validate_config(&env, &config)?;
        store_config(&env, &config);
        store_reserved(&env, 0);
        store_next_batch_id(&env, 1);
        Ok(())
    }

    pub fn pause_enrollment(env: Env, flag: bool) -> Result<(), Error> {
        let mut config = load_config(&env)?;
        config.pause_guardian.require_auth();
        config.enrollment_paused = flag;
        store_config(&env, &config);
        PauseChanged {
            version: EVENT_VERSION,
            enrollment_paused: flag,
        }
        .publish(&env);
        Ok(())
    }

    pub fn register_cooperative(
        env: Env,
        address: Address,
        org_ref: BytesN<32>,
        active: bool,
    ) -> Result<(), Error> {
        let config = load_config(&env)?;
        config.admin.require_auth();
        if org_ref == zero_bytes(&env) {
            return Err(Error::InvalidConfig);
        }
        wallet_bytes(&address)?;
        if active {
            store_cooperative(&env, &address, &org_ref);
        } else {
            remove_cooperative(&env, &address);
        }
        CooperativeSet {
            version: EVENT_VERSION,
            address,
            org_ref,
            active,
        }
        .publish(&env);
        Ok(())
    }

    pub fn rotate_oracle_signers(
        env: Env,
        new_keys: Vec<BytesN<32>>,
        new_threshold: u32,
    ) -> Result<(), Error> {
        let mut config = load_config(&env)?;
        config.admin.require_auth();
        if config.open_proposals != 0 {
            return Err(Error::OpenProposalExists);
        }
        validate_oracle_config(&env, &new_keys, new_threshold)?;
        config.oracle_signers = new_keys;
        config.oracle_threshold = new_threshold;
        store_config(&env, &config);
        OracleRotated {
            version: EVENT_VERSION,
            signer_count: config.oracle_signers.len(),
            threshold: new_threshold,
        }
        .publish(&env);
        Ok(())
    }

    pub fn deposit_capital(env: Env, amount: i128) -> Result<(), Error> {
        let config = load_config(&env)?;
        config.capital_provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let contract = env.current_contract_address();
        let token = TokenClient::new(&env, &config.usdc);
        token.transfer(&config.capital_provider, &contract, &amount);
        let balance = token.balance(&contract);
        let reserved = load_reserved(&env)?;
        let free = free_capital(balance, reserved)?;
        CapitalDeposited {
            version: EVENT_VERSION,
            amount,
            free_capital: free,
        }
        .publish(&env);
        Ok(())
    }

    pub fn withdraw_free_capital(env: Env, amount: i128, to: Address) -> Result<(), Error> {
        let config = load_config(&env)?;
        config.capital_provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let contract = env.current_contract_address();
        let token = TokenClient::new(&env, &config.usdc);
        let balance_before = token.balance(&contract);
        let reserved = load_reserved(&env)?;
        let free_before = free_capital(balance_before, reserved)?;
        if amount > free_before {
            return Err(Error::InsufficientFreeCapital);
        }
        token.transfer(&contract, &to, &amount);
        let free_after = free_before
            .checked_sub(amount)
            .ok_or(Error::ArithmeticOverflow)?;
        CapitalWithdrawn {
            version: EVENT_VERSION,
            amount,
            to,
            free_capital: free_after,
        }
        .publish(&env);
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_batch(
        env: Env,
        org_ref: BytesN<32>,
        grid_ref: BytesN<32>,
        challenger: Address,
        batch_uuid: BytesN<32>,
        season_start_ts: u64,
        season_end_ts: u64,
        evaluation_ts: u64,
        threshold_mm_x100: u32,
        payout_amount: i128,
        enrollment_count: u32,
        merkle_root: BytesN<32>,
        premium: i128,
    ) -> Result<u64, Error> {
        let config = load_config(&env)?;
        if config.enrollment_paused {
            return Err(Error::EnrollmentPaused);
        }
        challenger.require_auth();
        let registered_org =
            load_cooperative(&env, &challenger).ok_or(Error::CooperativeNotRegistered)?;
        if registered_org != org_ref {
            return Err(Error::CooperativeNotRegistered);
        }
        if org_ref == zero_bytes(&env) || grid_ref == zero_bytes(&env) || threshold_mm_x100 == 0 {
            return Err(Error::InvalidThreshold);
        }
        if batch_uuid == zero_bytes(&env) {
            return Err(Error::InvalidBatchUuid);
        }
        let now = env.ledger().timestamp();
        if !(now < season_start_ts
            && season_start_ts < season_end_ts
            && season_end_ts < evaluation_ts)
        {
            return Err(Error::InvalidTimeWindow);
        }
        let batch_liability = liability(payout_amount, enrollment_count)?;
        if premium < 0 {
            return Err(Error::InvalidAmount);
        }

        let contract = env.current_contract_address();
        let token = TokenClient::new(&env, &config.usdc);
        let balance_before = token.balance(&contract);
        let reserved_before = load_reserved(&env)?;
        let free_before = free_capital(balance_before, reserved_before)?;
        if !covers_liability(free_before, premium, batch_liability)? {
            return Err(Error::InsufficientFreeCapital);
        }

        if premium > 0 {
            token.transfer(&challenger, &contract, &premium);
        }

        let batch_id = load_next_batch_id(&env)?;
        let next_id = batch_id.checked_add(1).ok_or(Error::ArithmeticOverflow)?;
        let reserved_after = reserved_before
            .checked_add(batch_liability)
            .ok_or(Error::ArithmeticOverflow)?;
        let batch = Batch {
            org_ref: org_ref.clone(),
            grid_ref: grid_ref.clone(),
            challenger: challenger.clone(),
            batch_uuid: batch_uuid.clone(),
            season_start_ts,
            season_end_ts,
            evaluation_ts,
            threshold_mm_x100,
            payout_amount,
            enrollment_count,
            merkle_root: merkle_root.clone(),
            liability: batch_liability,
            status: BatchStatus::Active,
            proposed_rainfall_mm_x100: None,
            proposed_data_hash: None,
            proposed_at: None,
            challenge_deadline: None,
            resolved_at: None,
            paid_amount: 0,
        };
        store_batch(&env, batch_id, &batch);
        store_reserved(&env, reserved_after);
        store_next_batch_id(&env, next_id);

        BatchCreated {
            version: EVENT_VERSION,
            batch_id,
            org_ref,
            grid_ref,
            liability: batch_liability,
            merkle_root,
            evaluation_ts,
            threshold_mm_x100,
        }
        .publish(&env);
        Ok(batch_id)
    }

    pub fn propose_observation(
        env: Env,
        batch_id: u64,
        rainfall_mm_x100: u32,
        data_hash: BytesN<32>,
        observed_at: u64,
        signatures: Vec<OracleSignature>,
    ) -> Result<(), Error> {
        let mut config = load_config(&env)?;
        let mut batch = load_batch(&env, batch_id)?;
        if batch.status != BatchStatus::Active {
            return Err(Error::InvalidBatchStatus);
        }
        let now = env.ledger().timestamp();
        if now < batch.evaluation_ts {
            return Err(Error::ProposalTooEarly);
        }
        let fallback_deadline = batch
            .evaluation_ts
            .checked_add(config.manual_grace_secs)
            .ok_or(Error::ArithmeticOverflow)?;
        if now > fallback_deadline {
            return Err(Error::ProposalTooLate);
        }

        let contract_id = contract_id_bytes(&env)?;
        let payload = observation_payload(
            &env,
            &contract_id,
            batch_id,
            rainfall_mm_x100,
            &data_hash,
            observed_at,
        )?;
        let valid_count = verify_signatures(
            &env,
            &payload,
            &config.oracle_signers,
            config.oracle_threshold,
            &signatures,
        )?;
        if valid_count < config.oracle_threshold {
            return Err(Error::InvalidOracleSignatures);
        }

        let challenge_deadline = now
            .checked_add(config.challenge_window_secs)
            .ok_or(Error::ArithmeticOverflow)?;
        let open_proposals = config
            .open_proposals
            .checked_add(1)
            .ok_or(Error::ArithmeticOverflow)?;

        batch.status = BatchStatus::Proposed;
        batch.proposed_rainfall_mm_x100 = Some(rainfall_mm_x100);
        batch.proposed_data_hash = Some(data_hash.clone());
        batch.proposed_at = Some(now);
        batch.challenge_deadline = Some(challenge_deadline);
        batch.resolved_at = None;
        config.open_proposals = open_proposals;
        store_batch(&env, batch_id, &batch);
        store_config(&env, &config);

        ObservationProposed {
            version: EVENT_VERSION,
            batch_id,
            rainfall_mm_x100,
            data_hash,
            challenge_deadline,
        }
        .publish(&env);
        Ok(())
    }

    pub fn challenge_observation(
        env: Env,
        batch_id: u64,
        challenger: Address,
        reason_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let mut config = load_config(&env)?;
        let mut batch = load_batch(&env, batch_id)?;
        if challenger != batch.challenger && challenger != config.risk_challenger {
            return Err(Error::Unauthorized);
        }
        challenger.require_auth();
        if batch.status != BatchStatus::Proposed {
            return Err(Error::InvalidBatchStatus);
        }
        let deadline = batch.challenge_deadline.ok_or(Error::InvalidBatchStatus)?;
        if env.ledger().timestamp() >= deadline {
            return Err(Error::ChallengeWindowClosed);
        }
        if reason_hash == zero_bytes(&env) {
            return Err(Error::InvalidEvidence);
        }
        batch.status = BatchStatus::Disputed;
        config.open_proposals = config
            .open_proposals
            .checked_sub(1)
            .ok_or(Error::ArithmeticOverflow)?;
        store_batch(&env, batch_id, &batch);
        store_config(&env, &config);
        ObservationChallenged {
            version: EVENT_VERSION,
            batch_id,
            reason_hash,
        }
        .publish(&env);
        Ok(())
    }

    pub fn finalize_batch(env: Env, batch_id: u64) -> Result<(), Error> {
        let mut config = load_config(&env)?;
        let mut batch = load_batch(&env, batch_id)?;
        if batch.status != BatchStatus::Proposed {
            return Err(Error::InvalidBatchStatus);
        }
        let deadline = batch.challenge_deadline.ok_or(Error::InvalidBatchStatus)?;
        let now = env.ledger().timestamp();
        if now < deadline {
            return Err(Error::ChallengeWindowOpen);
        }
        let rainfall = batch
            .proposed_rainfall_mm_x100
            .ok_or(Error::InvalidBatchStatus)?;
        let status = if is_triggered(rainfall, batch.threshold_mm_x100) {
            BatchStatus::Triggered
        } else {
            BatchStatus::Expired
        };
        if status == BatchStatus::Expired {
            let reserved = load_reserved(&env)?;
            let reserved_after = reserved
                .checked_sub(batch.liability)
                .ok_or(Error::ArithmeticOverflow)?;
            store_reserved(&env, reserved_after);
        }
        batch.status = status;
        batch.resolved_at = Some(now);
        config.open_proposals = config
            .open_proposals
            .checked_sub(1)
            .ok_or(Error::ArithmeticOverflow)?;
        store_batch(&env, batch_id, &batch);
        store_config(&env, &config);
        BatchFinalized {
            version: EVENT_VERSION,
            batch_id,
            status,
        }
        .publish(&env);
        Ok(())
    }

    pub fn resolve_batch(
        env: Env,
        batch_id: u64,
        triggered: bool,
        evidence_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let config = load_config(&env)?;
        config.admin.require_auth();
        if evidence_hash == zero_bytes(&env) {
            return Err(Error::InvalidEvidence);
        }
        let mut batch = load_batch(&env, batch_id)?;
        let now = env.ledger().timestamp();
        match batch.status {
            BatchStatus::Disputed => {}
            BatchStatus::Active => {
                let fallback_deadline = batch
                    .evaluation_ts
                    .checked_add(config.manual_grace_secs)
                    .ok_or(Error::ArithmeticOverflow)?;
                if now <= fallback_deadline {
                    return Err(Error::InvalidBatchStatus);
                }
            }
            _ => return Err(Error::InvalidBatchStatus),
        }
        let status = if triggered {
            BatchStatus::Triggered
        } else {
            BatchStatus::Expired
        };
        if status == BatchStatus::Expired {
            let reserved = load_reserved(&env)?;
            let reserved_after = reserved
                .checked_sub(batch.liability)
                .ok_or(Error::ArithmeticOverflow)?;
            store_reserved(&env, reserved_after);
        }
        batch.status = status;
        batch.resolved_at = Some(now);
        store_batch(&env, batch_id, &batch);
        BatchResolved {
            version: EVENT_VERSION,
            batch_id,
            status,
            evidence_hash,
        }
        .publish(&env);
        Ok(())
    }

    pub fn claim(
        env: Env,
        batch_id: u64,
        wallet: Address,
        proof: Vec<BytesN<32>>,
    ) -> Result<(), Error> {
        let config = load_config(&env)?;
        let mut batch = load_batch(&env, batch_id)?;
        if batch.status != BatchStatus::Triggered {
            return Err(Error::InvalidBatchStatus);
        }
        wallet_bytes(&wallet)?;
        let leaf_hash = hash_leaf(&env, &batch.batch_uuid, &wallet, batch.payout_amount)?;
        let proof_valid = verify_proof(
            &env,
            &batch.batch_uuid,
            &wallet,
            batch.payout_amount,
            &proof,
            &batch.merkle_root,
        )?;
        if !proof_valid {
            return Err(Error::InvalidMerkleProof);
        }

        let claim_key = DataKey::Claimed(leaf_hash.clone());
        if env.storage().persistent().has(&claim_key) {
            env.storage().persistent().extend_ttl(
                &claim_key,
                PERSISTENT_TTL_THRESHOLD,
                PERSISTENT_TTL_EXTEND,
            );
            return Err(Error::AlreadyClaimed);
        }

        let paid_amount = batch
            .paid_amount
            .checked_add(batch.payout_amount)
            .ok_or(Error::ArithmeticOverflow)?;
        if paid_amount > batch.liability {
            return Err(Error::LiabilityExceeded);
        }
        let reserved = load_reserved(&env)?;
        let reserved_after = reserved
            .checked_sub(batch.payout_amount)
            .ok_or(Error::ArithmeticOverflow)?;

        // Mark the leaf claimed and update accounting before the token transfer.
        env.storage().persistent().set(&claim_key, &true);
        env.storage().persistent().extend_ttl(
            &claim_key,
            PERSISTENT_TTL_THRESHOLD,
            PERSISTENT_TTL_EXTEND,
        );
        batch.paid_amount = paid_amount;
        store_batch(&env, batch_id, &batch);
        store_reserved(&env, reserved_after);

        let contract = env.current_contract_address();
        TokenClient::new(&env, &config.usdc).transfer(&contract, &wallet, &batch.payout_amount);
        ClaimPaid {
            version: EVENT_VERSION,
            batch_id,
            wallet,
            amount: batch.payout_amount,
            leaf_hash,
        }
        .publish(&env);
        Ok(())
    }
}
