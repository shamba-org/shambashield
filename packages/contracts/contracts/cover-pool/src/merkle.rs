//! Merkle leaf and proof helpers.
//!
//! Format must match `packages/shared/src/merkle.ts`:
//! - Leaf preimage: 0x00 || "SHAMBA_LEAF_V1" || batch_uuid_32_bytes || wallet_32_bytes || payout_be_i128
//! - batch_uuid_32_bytes: the 16 UUID bytes followed by 16 zero bytes
//! - Leaf hash: SHA-256(leaf preimage)
//! - Node hash: SHA-256(0x01 || min(left, right) || max(left, right))
//!
//! Leaves bind the off-chain batch UUID, which both sides know before
//! registration. The on-chain batch ID is assigned at registration, so it
//! cannot be part of the leaf.
//!
//! V1 accepts Stellar account addresses only. Contract addresses are rejected.

use crate::errors::Error;
use crate::types::MAX_PROOF_DEPTH;
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::{Address, Bytes, BytesN, Env, Vec};

pub const LEAF_DOMAIN: &[u8] = b"SHAMBA_LEAF_V1";
pub const LEAF_PREFIX: u8 = 0x00;
pub const NODE_PREFIX: u8 = 0x01;

/// Return the 32-byte Ed25519 public key of a Stellar account address.
/// Reject contract and smart-account addresses.
pub fn wallet_bytes(wallet: &Address) -> Result<BytesN<32>, Error> {
    match wallet.to_payload() {
        Some(AddressPayload::AccountIdPublicKeyEd25519(bytes)) => Ok(bytes),
        _ => Err(Error::InvalidWallet),
    }
}

pub fn hash_leaf(
    env: &Env,
    batch_uuid: &BytesN<32>,
    wallet: &Address,
    payout_amount: i128,
) -> Result<BytesN<32>, Error> {
    let wallet_key = wallet_bytes(wallet)?;
    let mut preimage = Bytes::new(env);
    preimage.push_back(LEAF_PREFIX);
    preimage.extend_from_slice(LEAF_DOMAIN);
    preimage.extend_from_slice(&batch_uuid.to_array());
    preimage.extend_from_slice(&wallet_key.to_array());
    preimage.extend_from_slice(&payout_amount.to_be_bytes());
    Ok(env.crypto().sha256(&preimage).to_bytes())
}

pub fn hash_node(env: &Env, left: &BytesN<32>, right: &BytesN<32>) -> Result<BytesN<32>, Error> {
    let mut preimage = Bytes::new(env);
    preimage.push_back(NODE_PREFIX);
    if left <= right {
        preimage.extend_from_slice(&left.to_array());
        preimage.extend_from_slice(&right.to_array());
    } else {
        preimage.extend_from_slice(&right.to_array());
        preimage.extend_from_slice(&left.to_array());
    }
    Ok(env.crypto().sha256(&preimage).to_bytes())
}

pub fn verify_proof(
    env: &Env,
    batch_uuid: &BytesN<32>,
    wallet: &Address,
    payout_amount: i128,
    proof: &Vec<BytesN<32>>,
    root: &BytesN<32>,
) -> Result<bool, Error> {
    if proof.len() > MAX_PROOF_DEPTH {
        return Err(Error::InvalidMerkleProof);
    }
    let mut current = hash_leaf(env, batch_uuid, wallet, payout_amount)?;
    for sibling in proof.iter() {
        current = hash_node(env, &current, &sibling)?;
    }
    Ok(&current == root)
}
