//! Oracle observation payload and signature checks.
//!
//! Signed payload:
//! SHA-256("SHAMBA_OBS_V1" || contract_id_32_bytes || batch_id_be_u64
//!   || rainfall_mm_x100_be_u32 || data_hash_32_bytes || observed_at_be_u64)

use crate::errors::Error;
use crate::types::OracleSignature;
use soroban_sdk::{Bytes, BytesN, Env, Vec};

pub const OBSERVATION_DOMAIN: &[u8] = b"SHAMBA_OBS_V1";

pub fn observation_payload(
    env: &Env,
    contract_id: &BytesN<32>,
    batch_id: u64,
    rainfall_mm_x100: u32,
    data_hash: &BytesN<32>,
    observed_at: u64,
) -> Result<BytesN<32>, Error> {
    let mut data = Bytes::new(env);
    data.extend_from_slice(OBSERVATION_DOMAIN);
    data.extend_from_slice(&contract_id.to_array());
    data.extend_from_slice(&batch_id.to_be_bytes());
    data.extend_from_slice(&rainfall_mm_x100.to_be_bytes());
    data.extend_from_slice(&data_hash.to_array());
    data.extend_from_slice(&observed_at.to_be_bytes());
    Ok(env.crypto().sha256(&data).to_bytes())
}

fn is_configured_signer(signers: &Vec<BytesN<32>>, signer: &BytesN<32>) -> bool {
    for configured in signers.iter() {
        if &configured == signer {
            return true;
        }
    }
    false
}

/// Return the number of distinct valid signer signatures, or an error.
///
/// Each entry names the configured signer key and carries its 64-byte
/// signature. Unauthorized keys, duplicate signer keys, too few signatures, and
/// too many entries return `InvalidOracleSignatures`. A cryptographically
/// invalid signature traps in `ed25519_verify`, so the whole call fails and
/// does not change state.
pub fn verify_signatures(
    env: &Env,
    payload: &BytesN<32>,
    signers: &Vec<BytesN<32>>,
    threshold: u32,
    signatures: &Vec<OracleSignature>,
) -> Result<u32, Error> {
    if threshold == 0 || threshold > signers.len() {
        return Err(Error::InvalidThreshold);
    }
    if signatures.len() < threshold || signatures.len() > signers.len() {
        return Err(Error::InvalidOracleSignatures);
    }

    let message: Bytes = payload.into();
    let mut valid_count = 0u32;
    for i in 0..signatures.len() {
        let entry = signatures.get(i).ok_or(Error::InvalidOracleSignatures)?;
        if !is_configured_signer(signers, &entry.signer) {
            return Err(Error::InvalidOracleSignatures);
        }
        for j in 0..i {
            let previous = signatures.get(j).ok_or(Error::InvalidOracleSignatures)?;
            if previous.signer == entry.signer {
                return Err(Error::InvalidOracleSignatures);
            }
        }
        env.crypto()
            .ed25519_verify(&entry.signer, &message, &entry.signature);
        valid_count = valid_count
            .checked_add(1)
            .ok_or(Error::ArithmeticOverflow)?;
    }
    if valid_count < threshold {
        return Err(Error::InvalidOracleSignatures);
    }
    Ok(valid_count)
}
