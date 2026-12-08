#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, BytesN, Env,
};

#[contracttype]
enum InstanceKey {
    Writer,
}

#[contracttype]
enum ProofKey {
    Proof(BytesN<32>, u32),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ProofError {
    DigestConflict = 1,
}

#[contractevent(data_format = "single-value")]
pub struct ProofRecorded {
    #[topic]
    pub proof_ref: BytesN<32>,
    #[topic]
    pub version: u32,
    pub digest: BytesN<32>,
}

#[contract]
pub struct FinTrustProof;

#[contractimpl]
impl FinTrustProof {
    pub fn __constructor(env: Env, writer: Address) {
        env.storage().instance().set(&InstanceKey::Writer, &writer);
    }

    pub fn record_proof(
        env: Env,
        proof_ref: BytesN<32>,
        version: u32,
        digest: BytesN<32>,
    ) -> Result<(), ProofError> {
        let writer: Address = env.storage().instance().get(&InstanceKey::Writer).unwrap();
        writer.require_auth();

        let key = ProofKey::Proof(proof_ref.clone(), version);
        let proofs = env.storage().persistent();
        if let Some(existing) = proofs.get::<_, BytesN<32>>(&key) {
            return if existing == digest {
                Ok(())
            } else {
                Err(ProofError::DigestConflict)
            };
        }

        proofs.set(&key, &digest);
        ProofRecorded {
            proof_ref,
            version,
            digest,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_proof(env: Env, proof_ref: BytesN<32>, version: u32) -> Option<BytesN<32>> {
        env.storage()
            .persistent()
            .get(&ProofKey::Proof(proof_ref, version))
    }
}

#[cfg(test)]
mod test;
