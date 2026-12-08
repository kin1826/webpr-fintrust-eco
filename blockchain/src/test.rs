use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events as _, MockAuth, MockAuthInvoke},
    vec, Error, IntoVal,
};

fn setup() -> (Env, Address, Address) {
    let env = Env::new_with_config(soroban_sdk::testutils::EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    let writer = Address::generate(&env);
    let id = env.register(FinTrustProof, (&writer,));
    (env, writer, id)
}

#[test]
fn stores_and_reads_a_proof_and_publishes_its_event() {
    let (env, writer, id) = setup();
    let client = FinTrustProofClient::new(&env, &id);
    let proof_ref = BytesN::from_array(&env, &[42; 32]);
    let digest = BytesN::from_array(&env, &[69; 32]);
    assert_eq!(client.get_proof(&proof_ref, &1), None);

    let args = (&proof_ref, &1u32, &digest).into_val(&env);
    client
        .mock_auths(&[MockAuth {
            address: &writer,
            invoke: &MockAuthInvoke {
                contract: &id,
                fn_name: "record_proof",
                args,
                sub_invokes: &[],
            },
        }])
        .record_proof(&proof_ref, &1, &digest);

    assert_eq!(
        env.events().all(),
        vec![
            &env,
            (
                id.clone(),
                (
                    soroban_sdk::Symbol::new(&env, "proof_recorded"),
                    &proof_ref,
                    1u32
                )
                    .into_val(&env),
                digest.clone().into_val(&env),
            ),
        ]
    );
    assert_eq!(client.get_proof(&proof_ref, &1), Some(digest));
}

#[test]
fn rejects_missing_and_wrong_writer_authorization() {
    let (env, _, id) = setup();
    let caller = Address::generate(&env);
    let client = FinTrustProofClient::new(&env, &id);
    let proof_ref = BytesN::from_array(&env, &[42; 32]);
    let digest = BytesN::from_array(&env, &[69; 32]);
    let auth_error = Err(Err(soroban_sdk::InvokeError::Abort));

    assert_eq!(client.try_record_proof(&proof_ref, &1, &digest), auth_error);
    let other_auth = [MockAuth {
        address: &caller,
        invoke: &MockAuthInvoke {
            contract: &id,
            fn_name: "record_proof",
            args: (&proof_ref, &1u32, &digest).into_val(&env),
            sub_invokes: &[],
        },
    }];
    assert_eq!(
        client
            .mock_auths(&other_auth)
            .try_record_proof(&proof_ref, &1, &digest),
        auth_error
    );
    assert_eq!(client.get_proof(&proof_ref, &1), None);
}

#[test]
fn same_digest_is_idempotent_and_conflict_preserves_original() {
    let (env, _, id) = setup();
    let client = FinTrustProofClient::new(&env, &id);
    let authorized = client.mock_all_auths();
    let proof_ref = BytesN::from_array(&env, &[42; 32]);
    let first_digest = BytesN::from_array(&env, &[14; 32]);
    let other_digest = BytesN::from_array(&env, &[28; 32]);

    authorized.record_proof(&proof_ref, &1, &first_digest);
    assert_eq!(env.events().all().events().len(), 1);
    assert_eq!(
        client.try_record_proof(&proof_ref, &1, &first_digest),
        Err(Err(soroban_sdk::InvokeError::Abort))
    );
    assert!(env.events().all().events().is_empty());

    authorized.record_proof(&proof_ref, &1, &first_digest);
    assert!(env.events().all().events().is_empty());

    assert_eq!(
        authorized.try_record_proof(&proof_ref, &1, &other_digest),
        Err(Ok(ProofError::DigestConflict))
    );
    assert_eq!(
        Error::from(ProofError::DigestConflict),
        Error::from_contract_error(1)
    );
    assert!(env.events().all().events().is_empty());
    assert_eq!(client.get_proof(&proof_ref, &1), Some(first_digest));
}

#[test]
fn writer_authorization_binds_the_digest() {
    let (env, writer, id) = setup();
    let client = FinTrustProofClient::new(&env, &id);
    let proof_ref = BytesN::from_array(&env, &[42; 32]);
    let signed_digest = BytesN::from_array(&env, &[8; 32]);
    let changed_digest = BytesN::from_array(&env, &[9; 32]);
    let auth = [MockAuth {
        address: &writer,
        invoke: &MockAuthInvoke {
            contract: &id,
            fn_name: "record_proof",
            args: (&proof_ref, &1u32, &signed_digest).into_val(&env),
            sub_invokes: &[],
        },
    }];

    assert_eq!(
        client
            .mock_auths(&auth)
            .try_record_proof(&proof_ref, &1, &changed_digest),
        Err(Err(soroban_sdk::InvokeError::Abort))
    );
    assert_eq!(client.get_proof(&proof_ref, &1), None);
}

#[test]
fn stores_versions_independently_at_u32_boundaries() {
    let (env, _, id) = setup();
    let client = FinTrustProofClient::new(&env, &id);
    let authorized = client.mock_all_auths();
    let proof_ref = BytesN::from_array(&env, &[0; 32]);
    let first_digest = BytesN::from_array(&env, &[0; 32]);
    let last_digest = BytesN::from_array(&env, &[255; 32]);

    authorized.record_proof(&proof_ref, &u32::MIN, &first_digest);
    assert_eq!(client.get_proof(&proof_ref, &u32::MAX), None);
    authorized.record_proof(&proof_ref, &u32::MAX, &last_digest);

    assert_eq!(client.get_proof(&proof_ref, &u32::MIN), Some(first_digest));
    assert_eq!(client.get_proof(&proof_ref, &1), None);
    assert_eq!(client.get_proof(&proof_ref, &u32::MAX), Some(last_digest));
}
