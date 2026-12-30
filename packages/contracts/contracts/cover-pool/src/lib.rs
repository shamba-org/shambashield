#![no_std]

//! CoverPool: immutable drought cover pool for one season and one asset.
//!
//! Scaffold status: all contract entry points are stubs and return
//! `Error::NotImplemented`. Accounting, auth, Merkle checks, oracle checks,
//! events, and storage are not implemented yet. See `ARCHITECTURE.md`.

pub mod errors;
pub mod events;
pub mod merkle;
pub mod oracle;
pub mod pool;
pub mod types;

#[cfg(test)]
mod test;

use crate::errors::Error;
use crate::types::Config;
use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Vec};

#[contract]
pub struct CoverPool;

#[contractimpl]
impl CoverPool {
    pub fn initialize(env: Env, config: Config) -> Result<(), Error> {
        let _ = (env, config);
        Err(Error::NotImplemented)
    }

    pub fn pause_enrollment(env: Env, flag: bool) -> Result<(), Error> {
        let _ = (env, flag);
        Err(Error::NotImplemented)
    }

    pub fn register_cooperative(
        env: Env,
        address: Address,
        org_ref: BytesN<32>,
        active: bool,
    ) -> Result<(), Error> {
        let _ = (env, address, org_ref, active);
        Err(Error::NotImplemented)
    }

    pub fn rotate_oracle_signers(
        env: Env,
        new_keys: Vec<BytesN<32>>,
        new_threshold: u32,
    ) -> Result<(), Error> {
        let _ = (env, new_keys, new_threshold);
        Err(Error::NotImplemented)
    }

    pub fn deposit_capital(env: Env, amount: i128) -> Result<(), Error> {
        let _ = (env, amount);
        Err(Error::NotImplemented)
    }

    pub fn withdraw_free_capital(env: Env, amount: i128, to: Address) -> Result<(), Error> {
        let _ = (env, amount, to);
        Err(Error::NotImplemented)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_batch(
        env: Env,
        org_ref: BytesN<32>,
        grid_ref: BytesN<32>,
        challenger: Address,
        season_start_ts: u64,
        season_end_ts: u64,
        evaluation_ts: u64,
        threshold_mm_x100: u32,
        payout_amount: i128,
        enrollment_count: u32,
        merkle_root: BytesN<32>,
        premium: i128,
    ) -> Result<u64, Error> {
        let _ = (
            env,
            org_ref,
            grid_ref,
            challenger,
            season_start_ts,
            season_end_ts,
            evaluation_ts,
            threshold_mm_x100,
            payout_amount,
            enrollment_count,
            merkle_root,
            premium,
        );
        Err(Error::NotImplemented)
    }

    pub fn propose_observation(
        env: Env,
        batch_id: u64,
        rainfall_mm_x100: u32,
        data_hash: BytesN<32>,
        observed_at: u64,
        signatures: Vec<BytesN<64>>,
    ) -> Result<(), Error> {
        let _ = (
            env,
            batch_id,
            rainfall_mm_x100,
            data_hash,
            observed_at,
            signatures,
        );
        Err(Error::NotImplemented)
    }

    pub fn challenge_observation(
        env: Env,
        batch_id: u64,
        reason_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let _ = (env, batch_id, reason_hash);
        Err(Error::NotImplemented)
    }

    pub fn finalize_batch(env: Env, batch_id: u64) -> Result<(), Error> {
        let _ = (env, batch_id);
        Err(Error::NotImplemented)
    }

    pub fn resolve_batch(
        env: Env,
        batch_id: u64,
        triggered: bool,
        evidence_hash: BytesN<32>,
    ) -> Result<(), Error> {
        let _ = (env, batch_id, triggered, evidence_hash);
        Err(Error::NotImplemented)
    }

    pub fn claim(
        env: Env,
        batch_id: u64,
        wallet: Address,
        proof: Vec<BytesN<32>>,
    ) -> Result<(), Error> {
        let _ = (env, batch_id, wallet, proof);
        Err(Error::NotImplemented)
    }
}
