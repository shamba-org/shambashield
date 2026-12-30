//! Oracle observation payload and signature checks.
//!
//! Signed payload:
//! SHA-256("SHAMBA_OBS_V1" || contract_id_32_bytes || batch_id_be_u64
//!   || rainfall_mm_x100_be_u32 || data_hash_32_bytes || observed_at_be_u64)
//!
//! Scaffold status: helpers are stubs.

use crate::errors::Error;
use soroban_sdk::{BytesN, Env, Vec};

pub const OBSERVATION_DOMAIN: &[u8] = b"SHAMBA_OBS_V1";

pub fn observation_payload(
    env: &Env,
    contract_id: &BytesN<32>,
    batch_id: u64,
    rainfall_mm_x100: u32,
    data_hash: &BytesN<32>,
    observed_at: u64,
) -> Result<BytesN<32>, Error> {
    let _ = (
        env,
        contract_id,
        batch_id,
        rainfall_mm_x100,
        data_hash,
        observed_at,
    );
    Err(Error::NotImplemented)
}

/// Return the number of distinct valid signer signatures, or an error.
pub fn verify_signatures(
    env: &Env,
    payload: &BytesN<32>,
    signatures: &Vec<BytesN<64>>,
) -> Result<u32, Error> {
    let _ = (env, payload, signatures);
    Err(Error::NotImplemented)
}
