use crate::errors::Error;
use crate::types::MAX_BATCH_SIZE;

/// Batch liability in stroops: payout per farmer times enrolled farmers.
/// The caller cannot supply a different liability.
pub fn liability(payout_amount: i128, enrollment_count: u32) -> Result<i128, Error> {
    if payout_amount <= 0 {
        return Err(Error::InvalidPayoutAmount);
    }
    if enrollment_count == 0 || enrollment_count > MAX_BATCH_SIZE {
        return Err(Error::InvalidBatchSize);
    }
    payout_amount
        .checked_mul(i128::from(enrollment_count))
        .ok_or(Error::ArithmeticOverflow)
}

/// Free capital equals pool balance minus reserved liability.
pub fn free_capital(pool_balance: i128, reserved_liability: i128) -> Result<i128, Error> {
    if pool_balance < 0 || reserved_liability < 0 {
        return Err(Error::InvalidConfig);
    }
    pool_balance
        .checked_sub(reserved_liability)
        .ok_or(Error::ArithmeticOverflow)
}

/// The trigger is strict: rainfall must be below the threshold. Equal does not trigger.
pub fn is_triggered(rainfall_mm_x100: u32, threshold_mm_x100: u32) -> bool {
    rainfall_mm_x100 < threshold_mm_x100
}

/// A batch is affordable only when free capital plus premium covers its liability.
pub fn covers_liability(
    free_capital_before: i128,
    premium: i128,
    liability: i128,
) -> Result<bool, Error> {
    if free_capital_before < 0 || premium < 0 || liability < 0 {
        return Err(Error::InvalidConfig);
    }
    let available = free_capital_before
        .checked_add(premium)
        .ok_or(Error::ArithmeticOverflow)?;
    Ok(available >= liability)
}
