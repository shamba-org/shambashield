//! Unit tests that cover scaffold helpers and stable codes.

use crate::errors::Error;
use crate::pool::{covers_liability, free_capital, is_triggered, liability};
use crate::types::{BatchStatus, MAX_BATCH_SIZE};

#[test]
fn liability_multiplies_payout_by_count() {
    assert_eq!(liability(100_000_000, 250), Ok(25_000_000_000));
}

#[test]
fn liability_rejects_bad_inputs() {
    assert_eq!(liability(0, 1), Err(Error::InvalidPayoutAmount));
    assert_eq!(liability(1, 0), Err(Error::InvalidBatchSize));
    assert_eq!(
        liability(1, MAX_BATCH_SIZE + 1),
        Err(Error::InvalidBatchSize)
    );
}

#[test]
fn free_capital_subtracts_reserved_liability() {
    assert_eq!(free_capital(1_000, 400), Ok(600));
    assert_eq!(free_capital(100, 200), Ok(-100));
    assert_eq!(free_capital(-1, 0), Err(Error::InvalidConfig));
}

#[test]
fn trigger_is_strictly_below_threshold() {
    assert!(is_triggered(9_999, 10_000));
    assert!(!is_triggered(10_000, 10_000));
    assert!(!is_triggered(10_001, 10_000));
}

#[test]
fn premium_can_fund_part_of_liability() {
    assert_eq!(covers_liability(500, 500, 1_000), Ok(true));
    assert_eq!(covers_liability(499, 500, 1_000), Ok(false));
}

#[test]
fn stable_codes_and_states_exist() {
    assert_eq!(Error::NotImplemented as u32, 100);
    assert_ne!(BatchStatus::Active, BatchStatus::Triggered);
}
