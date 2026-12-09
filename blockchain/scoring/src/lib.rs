#![no_std]

use soroban_sdk::{contract, contracterror, contractimpl};

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ScoreError {
    InvalidDebt = 1,
}

#[contract]
pub struct FinTrustScore;

#[contractimpl]
impl FinTrustScore {
    pub fn calculate_score(
        monthly_essential_expense_vnd: Option<u64>,
        has_debt: Option<bool>,
        outstanding_debt_vnd: Option<u64>,
        remaining_debt_months: Option<u32>,
        monthly_income_vnd: Option<u64>,
    ) -> Result<Option<u32>, ScoreError> {
        let (Some(expense), Some(has_debt), Some(debt), Some(months), Some(income)) = (
            monthly_essential_expense_vnd,
            has_debt,
            outstanding_debt_vnd,
            remaining_debt_months,
            monthly_income_vnd,
        ) else {
            return Ok(None);
        };
        if income == 0 {
            return Ok(None);
        }

        let payment = match (has_debt, debt, months) {
            (false, 0, 0) => 0,
            (true, 1.., 1..) => u128::from(debt).div_ceil(u128::from(months)),
            _ => return Err(ScoreError::InvalidDebt),
        };

        let income = u128::from(income);
        // All nonpositive surpluses clamp to zero after division.
        let surplus = income.saturating_sub(u128::from(expense) + payment);
        let cash_score = (surplus * 200 / income).min(100) as u32;
        let debt_score = 100 - (payment * 200 / income).min(100) as u32;
        Ok(Some((7 * cash_score + 3 * debt_score + 5) / 10))
    }
}
