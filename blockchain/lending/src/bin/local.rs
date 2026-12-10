//! Execute one synthetic sequence on the actual LendingRules WASM.
use std::{env, error::Error as StdError, fs, io};

use serde::{Deserialize, Serialize};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, Events as _, Ledger as _, MockAuth, MockAuthInvoke},
    xdr::{ContractEvent, ContractEventBody, Limits, ReadXdr, ScError, ScVal, WriteXdr},
    Address, Env, Error, Symbol, TryFromVal, Val, Vec,
};

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Role {
    PolicyWriter,
    RevisionWriter,
    Evaluator,
}

#[derive(Deserialize)]
struct Call {
    function: String,
    args: std::vec::Vec<String>,
    ledger_time: Option<String>,
    auth: Option<Role>,
}

#[derive(Serialize)]
struct Receipt {
    result_xdr: String,
    events_xdr: std::vec::Vec<String>,
}

fn invoke(
    env: &Env,
    id: &Address,
    roles: &[Address; 3],
    call: Call,
) -> Result<Receipt, Box<dyn StdError>> {
    if let Some(timestamp) = call.ledger_time {
        env.ledger().set_timestamp(timestamp.parse()?);
    }
    let function = Symbol::new(env, &call.function);
    let mut args = Vec::<Val>::new(env);
    for xdr in call.args {
        let value = ScVal::from_xdr_base64(xdr, Limits::none())?;
        args.push_back(
            Val::try_from_val(env, &value)
                .map_err(|err| format!("argument conversion: {err:?}"))?,
        );
    }

    if let Some(role) = call.auth {
        let address = match role {
            Role::PolicyWriter => &roles[0],
            Role::RevisionWriter => &roles[1],
            Role::Evaluator => &roles[2],
        };
        env.mock_auths(&[MockAuth {
            address,
            invoke: &MockAuthInvoke {
                contract: id,
                fn_name: &call.function,
                args: args.clone(),
                sub_invokes: &[],
            },
        }]);
    } else {
        env.mock_auths(&[]);
    }

    let result = match env.try_invoke_contract::<Val, Error>(id, &function, args) {
        Ok(Ok(value)) => ScVal::try_from_val(env, &value)
            .map_err(|err| format!("argument conversion: {err:?}"))?,
        Err(Ok(error)) => {
            // try_call coarsens host errors. The top-level diagnostic retains the cause.
            let original = env
                .host()
                .get_events()?
                .0
                .into_iter()
                .rev()
                .find_map(|entry| {
                    let ContractEventBody::V0(body) = &entry.event.body;
                    match body.topics.as_slice() {
                        [ScVal::Symbol(symbol), ScVal::Error(error)]
                            if symbol.0.as_slice() == b"error" =>
                        {
                            Some(error.clone())
                        }
                        _ => None,
                    }
                });
            let error: ScError = error.try_into()?;
            ScVal::Error(original.unwrap_or(error))
        }
        other => return Err(format!("unexpected host result: {other:?}").into()),
    };
    let events_xdr = env
        .events()
        .all()
        .events()
        .iter()
        .map(|event: &ContractEvent| event.to_xdr_base64(Limits::none()))
        .collect::<Result<_, _>>()?;
    Ok(Receipt {
        result_xdr: result.to_xdr_base64(Limits::none())?,
        events_xdr,
    })
}

fn main() -> Result<(), Box<dyn StdError>> {
    let wasm = fs::read(
        env::args_os()
            .nth(1)
            .ok_or("usage: fintrust-lending-local <wasm> < calls.json")?,
    )?;
    let calls: std::vec::Vec<Call> = serde_json::from_reader(io::stdin().lock())?;
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    let roles = std::array::from_fn(|_| Address::generate(&env));
    let id = env.register(wasm.as_slice(), (&roles[0], &roles[1], &roles[2]));
    let results = calls
        .into_iter()
        .map(|call| invoke(&env, &id, &roles, call))
        .collect::<Result<std::vec::Vec<_>, _>>()?;
    serde_json::to_writer(io::stdout().lock(), &results)?;
    Ok(())
}
