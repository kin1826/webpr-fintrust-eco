use super::*;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DtiPolicy {
    pub base: Policy,
    pub max_projected_dti_bps: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct DtiRequest {
    pub base: EvaluationRequest,
    pub verified_income_6m_total_vnd: Option<u64>,
}

#[contracttype]
enum DtiKey {
    Policy(PolicyRef),
}

#[contractimpl]
impl LendingRules {
    pub fn register_dti_policy(
        env: Env,
        policy_ref: PolicyRef,
        policy: DtiPolicy,
    ) -> Result<(), LendingError> {
        require_role(&env, Role::PolicyWriter);
        policy_ref.validate()?;
        policy.base.validate()?;
        if policy.max_projected_dti_bps > 10_000 {
            return Err(LendingError::InvalidPolicy);
        }
        let key = DtiKey::Policy(policy_ref);
        let storage = env.storage().persistent();
        if let Some(existing) = storage.get::<_, DtiPolicy>(&key) {
            return if existing == policy {
                Ok(())
            } else {
                Err(LendingError::PolicyConflict)
            };
        }
        let ttl = env.storage().max_ttl().min(518_400);
        storage.set(&key, &policy);
        storage.extend_ttl(&key, ttl, ttl);
        Ok(())
    }

    pub fn get_dti_policy(env: Env, policy_ref: PolicyRef) -> Option<DtiPolicy> {
        env.storage().persistent().get(&DtiKey::Policy(policy_ref))
    }

    pub fn evaluate_dti_lookup(env: Env, request: DtiRequest) -> Result<Decision, LendingError> {
        require_role(&env, Role::Evaluator);
        let base = &request.base;
        validate_ref(&base.application_ref)?;
        if !matches!(base.attempt, 1 | 2) {
            return Err(LendingError::InvalidInput);
        }
        let mut preimage = Bytes::from_slice(&env, b"fintrust/lending-rules-v2/evaluate-lookup\0");
        preimage.append(&request.clone().to_xdr(&env));
        let fingerprint = env.crypto().sha256(&preimage).to_bytes();
        lookup::evaluate_round(
            &env,
            base,
            fingerprint,
            || {
                Self::get_dti_policy(env.clone(), base.policy_ref.clone())
                    .ok_or(LendingError::PolicyNotFound)
            },
            |policy| {
                let mut reasons = eligibility::check(&env, base, &policy.base)?;
                let income = request
                    .verified_income_6m_total_vnd
                    .filter(|&value| value > 0)
                    .ok_or(LendingError::DataRequired)?;
                let obligation = u128::from(base.snapshot.current_monthly_obligation_vnd)
                    + u128::from(base.snapshot.proposed_monthly_payment_vnd);
                // Monthly verified income is the six-month total divided by six.
                if obligation * 60_000
                    > u128::from(income) * u128::from(policy.max_projected_dti_bps)
                {
                    reasons.push_back(12);
                }
                Ok(reasons)
            },
        )
    }
}
