#![no_std]

mod eligibility;
#[cfg(feature = "lookup-rounds")]
mod lookup;
#[cfg(feature = "projected-dti")]
mod projected_dti;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, xdr::ToXdr, Address, Bytes,
    BytesN, Env, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyRef {
    pub policy_id: BytesN<32>,
    pub policy_version: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ComponentScores {
    pub cash_flow: Option<u32>,
    pub debt_capacity: Option<u32>,
    pub income_stability: Option<u32>,
    pub reserve: Option<u32>,
    pub savings: Option<u32>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub component_min: ComponentScores,
    pub fhs_floor: u32,
    pub max_active_overdue_days: Option<u32>,
    pub max_amount_vnd: u64,
    pub max_late_installments: Option<u32>,
    pub max_monthly_obligation_vnd: u64,
    pub max_term_months: u32,
    pub min_amount_vnd: u64,
    pub min_term_months: u32,
    pub rules_version: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Snapshot {
    pub active_overdue_days: u32,
    pub borrower_ref: BytesN<32>,
    pub borrower_revision: u64,
    pub component_scores: ComponentScores,
    pub current_monthly_obligation_vnd: u64,
    pub expires_at: u64,
    pub fhs_total: u32,
    pub issued_at: u64,
    pub late_installments: u32,
    pub outstanding_debt_vnd: u64,
    pub policy_ref: PolicyRef,
    pub proposed_monthly_payment_vnd: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct EvaluationRequest {
    pub amount_vnd: u64,
    pub application_ref: BytesN<32>,
    pub attempt: u32,
    pub borrower_ref: BytesN<32>,
    pub policy_ref: PolicyRef,
    pub snapshot: Snapshot,
    pub term_months: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Decision {
    pub borrower_revision: u64,
    pub evaluated_at: u64,
    pub fingerprint: BytesN<32>,
    pub outcome: u32,
    pub policy_ref: PolicyRef,
    pub reasons: Vec<u32>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LendingError {
    InvalidPolicy = 1,
    PolicyConflict = 2,
    PolicyNotFound = 3,
    InvalidTerms = 4,
    InvalidInput = 5,
    SnapshotPolicyMismatch = 6,
    SnapshotBorrowerMismatch = 7,
    RevisionNotFound = 8,
    RevisionMismatch = 9,
    InvalidSnapshotWindow = 10,
    SnapshotNotYetValid = 11,
    SnapshotExpired = 12,
    DataRequired = 13,
    DecisionConflict = 14,
}

#[contracttype]
enum Role {
    PolicyWriter,
    RevisionWriter,
    Evaluator,
}

#[contracttype]
enum StorageKey {
    Policy(PolicyRef),
    BorrowerRevision(BytesN<32>),
    Decision(BytesN<32>, u32),
}

#[contractevent(data_format = "single-value")]
pub struct DecisionRecorded {
    #[topic]
    pub application_ref: BytesN<32>,
    #[topic]
    pub attempt: u32,
    pub decision: Decision,
}

fn require_role(env: &Env, role: Role) {
    let address: Address = env.storage().instance().get(&role).unwrap();
    address.require_auth();
}

fn validate_ref(reference: &BytesN<32>) -> Result<(), LendingError> {
    if reference.to_array() == [0; 32] {
        return Err(LendingError::InvalidInput);
    }
    Ok(())
}

impl PolicyRef {
    fn validate(&self) -> Result<(), LendingError> {
        validate_ref(&self.policy_id)?;
        if self.policy_version == 0 {
            return Err(LendingError::InvalidInput);
        }
        Ok(())
    }
}

fn store<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &StorageKey, value: &V) {
    let ttl = env.storage().max_ttl().min(518_400);
    let storage = env.storage().persistent();
    storage.set(key, value);
    storage.extend_ttl(key, ttl, ttl);
}

#[contract]
pub struct LendingRules;

#[contractimpl]
impl LendingRules {
    pub fn __constructor(
        env: Env,
        policy_writer: Address,
        revision_writer: Address,
        evaluator: Address,
    ) {
        let instance = env.storage().instance();
        instance.set(&Role::PolicyWriter, &policy_writer);
        instance.set(&Role::RevisionWriter, &revision_writer);
        instance.set(&Role::Evaluator, &evaluator);
        let ttl = env.storage().max_ttl().min(518_400);
        instance.extend_ttl(ttl, ttl);
    }

    pub fn register_policy(
        env: Env,
        policy_ref: PolicyRef,
        policy: Policy,
    ) -> Result<(), LendingError> {
        require_role(&env, Role::PolicyWriter);
        policy_ref.validate()?;
        policy.validate()?;
        let key = StorageKey::Policy(policy_ref);
        if let Some(existing) = env.storage().persistent().get::<_, Policy>(&key) {
            return if existing == policy {
                Ok(())
            } else {
                Err(LendingError::PolicyConflict)
            };
        }
        store(&env, &key, &policy);
        Ok(())
    }

    pub fn get_policy(env: Env, policy_ref: PolicyRef) -> Option<Policy> {
        env.storage()
            .persistent()
            .get(&StorageKey::Policy(policy_ref))
    }

    pub fn sync_borrower_revision(
        env: Env,
        borrower_ref: BytesN<32>,
        revision: u64,
    ) -> Result<(), LendingError> {
        require_role(&env, Role::RevisionWriter);
        validate_ref(&borrower_ref)?;
        if revision == 0 {
            return Err(LendingError::InvalidInput);
        }
        let key = StorageKey::BorrowerRevision(borrower_ref);
        if let Some(current) = env.storage().persistent().get::<_, u64>(&key) {
            if revision < current {
                return Err(LendingError::RevisionMismatch);
            }
            if revision == current {
                return Ok(());
            }
        }
        store(&env, &key, &revision);
        Ok(())
    }

    pub fn get_borrower_revision(env: Env, borrower_ref: BytesN<32>) -> Option<u64> {
        env.storage()
            .persistent()
            .get(&StorageKey::BorrowerRevision(borrower_ref))
    }

    pub fn evaluate(env: Env, request: EvaluationRequest) -> Result<Decision, LendingError> {
        require_role(&env, Role::Evaluator);
        validate_ref(&request.application_ref)?;
        if request.attempt == 0 {
            return Err(LendingError::InvalidInput);
        }
        let mut preimage = Bytes::from_slice(&env, b"fintrust/lending-rules-v1/evaluate\0");
        preimage.append(&request.clone().to_xdr(&env));
        let fingerprint = env.crypto().sha256(&preimage).to_bytes();
        let key = StorageKey::Decision(request.application_ref.clone(), request.attempt);
        if let Some(existing) = env.storage().persistent().get::<_, Decision>(&key) {
            return if existing.fingerprint == fingerprint {
                Ok(existing)
            } else {
                Err(LendingError::DecisionConflict)
            };
        }

        request.validate_refs()?;
        let snapshot = &request.snapshot;
        let policy = Self::get_policy(env.clone(), request.policy_ref.clone())
            .ok_or(LendingError::PolicyNotFound)?;
        let revision = Self::get_borrower_revision(env.clone(), request.borrower_ref.clone())
            .ok_or(LendingError::RevisionNotFound)?;
        if snapshot.borrower_revision != revision {
            return Err(LendingError::RevisionMismatch);
        }
        let now = env.ledger().timestamp();
        snapshot.validate_window(now)?;
        let reasons = eligibility::check(&env, &request, &policy)?;
        let decision = Decision {
            borrower_revision: revision,
            evaluated_at: now,
            fingerprint,
            outcome: if reasons.is_empty() { 1 } else { 2 },
            policy_ref: request.policy_ref,
            reasons,
        };
        store(&env, &key, &decision);
        DecisionRecorded {
            application_ref: request.application_ref,
            attempt: request.attempt,
            decision: decision.clone(),
        }
        .publish(&env);
        Ok(decision)
    }

    pub fn get_decision(env: Env, application_ref: BytesN<32>, attempt: u32) -> Option<Decision> {
        env.storage()
            .persistent()
            .get(&StorageKey::Decision(application_ref, attempt))
    }
}
