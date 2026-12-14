#![no_std]

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Vec};

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ScoreError {
    InvalidDebt = 1,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FourFactorScore {
    pub total: u32,
    pub repayment: u32,
    pub savings: u32,
    pub reserve: u32,
    pub stability: u32,
}

const MAX_VND: u64 = 9_007_199_254_740_991;

fn grade(thresholds: [u128; 4], meets: impl Fn(u128) -> bool) -> u32 {
    for (threshold, points) in thresholds.into_iter().zip([100, 85, 65, 40]) {
        if meets(threshold) {
            return points;
        }
    }
    0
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
    pub fn calculate_score_v2(
        history: Option<Vec<Option<u64>>>,
        expense_excluding_debt: Option<u64>,
        essentials: Option<u64>,
        reserve_balance: Option<u64>,
        monthly_debt_payment: Option<u64>,
    ) -> Option<FourFactorScore> {
        let (Some(history), Some(expense), Some(essentials), Some(balance), Some(payment)) = (
            history,
            expense_excluding_debt,
            essentials,
            reserve_balance,
            monthly_debt_payment,
        ) else {
            return None;
        };
        if history.len() != 6
            || essentials == 0
            || expense < essentials
            || [expense, essentials, balance, payment]
                .iter()
                .any(|&value| value > MAX_VND)
        {
            return None;
        }
        let mut sum = 0u128;
        let mut sum_squares = 0u128;
        for value in history {
            let amount = value.filter(|&amount| amount <= MAX_VND)?;
            let amount = u128::from(amount);
            sum += amount;
            sum_squares += amount * amount;
        }
        if sum == 0 {
            return None;
        }
        // The common denominator of the mean and population deviation cancels.
        let variance = 6 * sum_squares - sum * sum;
        let debt = 6 * u128::from(payment);
        let spend = 6 * u128::from(expense) + debt;
        let repayment = grade([15, 25, 35, 50], |limit| 100 * debt <= limit * sum);
        let savings = grade([25, 15, 5, 0], |limit| {
            100 * sum >= 100 * spend + limit * sum
        });
        let reserve = grade([12, 6, 2, 1], |limit| {
            2 * u128::from(balance) >= limit * u128::from(essentials)
        });
        let stability = grade([5, 15, 30, 50], |limit| {
            10000 * variance <= limit * limit * sum * sum
        });
        let total = (30 * repayment + 25 * savings + 25 * reserve + 20 * stability + 50) / 100;
        Some(FourFactorScore {
            total,
            repayment,
            savings,
            reserve,
            stability,
        })
    }
}
