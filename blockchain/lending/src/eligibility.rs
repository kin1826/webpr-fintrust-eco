use super::{validate_ref, ComponentScores, EvaluationRequest, LendingError, Policy, Snapshot};
use soroban_sdk::{Env, Vec};

impl ComponentScores {
    fn by_reason(&self) -> [(u32, Option<u32>); 5] {
        [
            (2, self.cash_flow),
            (3, self.debt_capacity),
            (4, self.savings),
            (5, self.reserve),
            (6, self.income_stability),
        ]
    }

    fn valid(&self) -> bool {
        self.by_reason()
            .iter()
            .all(|(_, score)| score.is_none_or(|value| value <= 100))
    }
}

impl Policy {
    pub(crate) fn validate(&self) -> Result<(), LendingError> {
        if self.rules_version != 1
            || self.fhs_floor > 100
            || !self.component_min.valid()
            || self.min_amount_vnd == 0
            || self.min_amount_vnd > self.max_amount_vnd
            || self.min_term_months == 0
            || self.min_term_months > self.max_term_months
        {
            return Err(LendingError::InvalidPolicy);
        }
        Ok(())
    }
}

impl EvaluationRequest {
    pub(crate) fn validate_refs(&self) -> Result<(), LendingError> {
        validate_ref(&self.borrower_ref)?;
        validate_ref(&self.snapshot.borrower_ref)?;
        self.policy_ref.validate()?;
        self.snapshot.policy_ref.validate()?;
        if self.snapshot.borrower_revision == 0 {
            return Err(LendingError::InvalidInput);
        }
        if self.snapshot.policy_ref != self.policy_ref {
            return Err(LendingError::SnapshotPolicyMismatch);
        }
        if self.snapshot.borrower_ref != self.borrower_ref {
            return Err(LendingError::SnapshotBorrowerMismatch);
        }
        Ok(())
    }
}

impl Snapshot {
    pub(crate) fn validate_window(&self, now: u64) -> Result<(), LendingError> {
        match self.expires_at.checked_sub(self.issued_at) {
            Some(1..=900) => (),
            _ => return Err(LendingError::InvalidSnapshotWindow),
        }
        if now < self.issued_at {
            return Err(LendingError::SnapshotNotYetValid);
        }
        if now >= self.expires_at {
            return Err(LendingError::SnapshotExpired);
        }
        Ok(())
    }
}

pub(crate) fn check(
    env: &Env,
    request: &EvaluationRequest,
    policy: &Policy,
) -> Result<Vec<u32>, LendingError> {
    let snapshot = &request.snapshot;
    if request.amount_vnd == 0 || request.term_months == 0 {
        return Err(LendingError::InvalidTerms);
    }
    if snapshot.fhs_total > 100
        || !snapshot.component_scores.valid()
        || snapshot.proposed_monthly_payment_vnd == 0
        || (snapshot.active_overdue_days > 0 && snapshot.late_installments == 0)
    {
        return Err(LendingError::InvalidInput);
    }
    let obligation = snapshot
        .current_monthly_obligation_vnd
        .checked_add(snapshot.proposed_monthly_payment_vnd)
        .ok_or(LendingError::InvalidInput)?;

    let mut reasons = Vec::new(env);
    if snapshot.fhs_total < policy.fhs_floor {
        reasons.push_back(1);
    }
    for ((reason, minimum), (_, score)) in policy
        .component_min
        .by_reason()
        .into_iter()
        .zip(snapshot.component_scores.by_reason())
    {
        if let Some(minimum) = minimum {
            if score.ok_or(LendingError::DataRequired)? < minimum {
                reasons.push_back(reason);
            }
        }
    }
    for (reason, failed) in [
        (7, obligation > policy.max_monthly_obligation_vnd),
        (
            8,
            policy
                .max_active_overdue_days
                .is_some_and(|limit| snapshot.active_overdue_days > limit),
        ),
        (
            9,
            policy
                .max_late_installments
                .is_some_and(|limit| snapshot.late_installments > limit),
        ),
        (
            10,
            !(policy.min_amount_vnd..=policy.max_amount_vnd).contains(&request.amount_vnd),
        ),
        (
            11,
            !(policy.min_term_months..=policy.max_term_months).contains(&request.term_months),
        ),
    ] {
        if failed {
            reasons.push_back(reason);
        }
    }
    Ok(reasons)
}
