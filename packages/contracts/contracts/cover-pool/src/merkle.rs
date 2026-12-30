//! Merkle leaf and proof helpers.
//!
//! Format must match `packages/shared/src/merkle.ts`:
//! - Leaf preimage: 0x00 || "SHAMBA_LEAF_V1" || batch_id_be_u64 || wallet_32_bytes || payout_be_i128
//! - Leaf hash: SHA-256(leaf preimage)
//! - Node hash: SHA-256(0x01 || min(left, right) || max(left, right))
//!
//! Scaffold status: helpers are stubs. Cross-language vectors are not generated yet.

use crate::errors::Error;
use soroban_sdk::{Address, BytesN, Env, Vec};

pub const LEAF_DOMAIN: &[u8] = b"SHAMBA_LEAF_V1";
pub const LEAF_PREFIX: u8 = 0x00;
pub const NODE_PREFIX: u8 = 0x01;

pub fn hash_leaf(
    env: &Env,
    batch_id: u64,
    wallet: &Address,
    payout_amount: i128,
) -> Result<BytesN<32>, Error> {
    let _ = (env, batch_id, wallet, payout_amount);
    Err(Error::NotImplemented)
}

pub fn hash_node(env: &Env, left: &BytesN<32>, right: &BytesN<32>) -> Result<BytesN<32>, Error> {
    let _ = (env, left, right);
    Err(Error::NotImplemented)
}

pub fn verify_proof(
    env: &Env,
    batch_id: u64,
    wallet: &Address,
    payout_amount: i128,
    proof: &Vec<BytesN<32>>,
    root: &BytesN<32>,
) -> Result<bool, Error> {
    let _ = (env, batch_id, wallet, payout_amount, proof, root);
    Err(Error::NotImplemented)
}
