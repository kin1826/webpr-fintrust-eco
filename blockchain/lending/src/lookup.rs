use super::*;

#[contracttype]
enum LookupKey {
    LookupRound(BytesN<32>, u32),
}

#[contracttype]
#[derive(Clone)]
struct LookupRound {
    borrower_ref: BytesN<32>,
    amount_vnd: u64,
    term_months: u32,
    decision: Decision,
}

#[contractevent(data_format = "single-value")]
pub struct LookupRoundRecorded {
    #[topic]
    pub application_ref: BytesN<32>,
    #[topic]
    pub round: u32,
    pub decision: Decision,
}

fn compute_decision<P>(
    env: &Env,
    request: &EvaluationRequest,
    fingerprint: BytesN<32>,
    policy: impl FnOnce() -> Result<P, LendingError>,
    check: impl FnOnce(&P) -> Result<Vec<u32>, LendingError>,
) -> Result<Decision, LendingError> {
    request.validate_refs()?;
    let snapshot = &request.snapshot;
    let policy = policy()?;
    let revision = LendingRules::get_borrower_revision(env.clone(), request.borrower_ref.clone())
        .ok_or(LendingError::RevisionNotFound)?;
    if snapshot.borrower_revision != revision {
        return Err(LendingError::RevisionMismatch);
    }
    let now = env.ledger().timestamp();
    snapshot.validate_window(now)?;
    let (outcome, reasons) = match check(&policy) {
        Ok(reasons) => (if reasons.is_empty() { 1 } else { 2 }, reasons),
        Err(LendingError::DataRequired) => (3, Vec::new(env)),
        Err(error) => return Err(error),
    };
    Ok(Decision {
        borrower_revision: revision,
        evaluated_at: now,
        fingerprint,
        outcome,
        policy_ref: request.policy_ref.clone(),
        reasons,
    })
}

#[contractimpl]
impl LendingRules {
    // Keep the lookup protocol separate from the v1 attempt ledger.
    pub fn evaluate_lookup(env: Env, request: EvaluationRequest) -> Result<Decision, LendingError> {
        require_role(&env, Role::Evaluator);
        validate_ref(&request.application_ref)?;
        if !matches!(request.attempt, 1 | 2) {
            return Err(LendingError::InvalidInput);
        }
        let mut preimage = Bytes::from_slice(&env, b"fintrust/lending-rules-v1/evaluate-lookup\0");
        preimage.append(&request.clone().to_xdr(&env));
        let fingerprint = env.crypto().sha256(&preimage).to_bytes();
        evaluate_round(
            &env,
            &request,
            fingerprint,
            || {
                LendingRules::get_policy(env.clone(), request.policy_ref.clone())
                    .ok_or(LendingError::PolicyNotFound)
            },
            |policy| eligibility::check(&env, &request, policy),
        )
    }

    pub fn get_lookup_decision(
        env: Env,
        application_ref: BytesN<32>,
        round: u32,
    ) -> Option<Decision> {
        env.storage()
            .persistent()
            .get::<_, LookupRound>(&LookupKey::LookupRound(application_ref, round))
            .map(|recorded| recorded.decision)
    }
}

pub(super) fn evaluate_round<P>(
    env: &Env,
    request: &EvaluationRequest,
    fingerprint: BytesN<32>,
    policy: impl FnOnce() -> Result<P, LendingError>,
    check: impl FnOnce(&P) -> Result<Vec<u32>, LendingError>,
) -> Result<Decision, LendingError> {
    let key = LookupKey::LookupRound(request.application_ref.clone(), request.attempt);
    if let Some(existing) = env.storage().persistent().get::<_, LookupRound>(&key) {
        return if existing.decision.fingerprint == fingerprint {
            Ok(existing.decision)
        } else {
            Err(LendingError::DecisionConflict)
        };
    }
    if request.attempt == 2 {
        let baseline_key = LookupKey::LookupRound(request.application_ref.clone(), 1);
        let baseline: LookupRound = env
            .storage()
            .persistent()
            .get(&baseline_key)
            .ok_or(LendingError::RevisionNotFound)?;
        if request.borrower_ref != baseline.borrower_ref {
            return Err(LendingError::SnapshotBorrowerMismatch);
        }
        if request.policy_ref != baseline.decision.policy_ref {
            return Err(LendingError::SnapshotPolicyMismatch);
        }
        if request.amount_vnd != baseline.amount_vnd || request.term_months != baseline.term_months
        {
            return Err(LendingError::InvalidTerms);
        }
        if request.snapshot.borrower_revision <= baseline.decision.borrower_revision {
            return Err(LendingError::RevisionMismatch);
        }
    }

    let decision = compute_decision(env, request, fingerprint, policy, check)?;
    let recorded = LookupRound {
        borrower_ref: request.borrower_ref.clone(),
        amount_vnd: request.amount_vnd,
        term_months: request.term_months,
        decision: decision.clone(),
    };
    let ttl = env.storage().max_ttl().min(518_400);
    let storage = env.storage().persistent();
    storage.set(&key, &recorded);
    storage.extend_ttl(&key, ttl, ttl);
    LookupRoundRecorded {
        application_ref: request.application_ref.clone(),
        round: request.attempt,
        decision: decision.clone(),
    }
    .publish(env);
    Ok(decision)
}
