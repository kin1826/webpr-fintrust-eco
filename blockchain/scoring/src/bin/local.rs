use std::{env, error::Error, fs, io};

use fintrust_score::{FinTrustScoreClient, ScoreError};
use serde::Deserialize;
use serde_json::json;
use soroban_sdk::{testutils::EnvTestConfig, Env};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Input {
    monthly_essential_expense_vnd: Option<String>,
    has_debt: Option<bool>,
    outstanding_debt_vnd: Option<String>,
    remaining_debt_months: Option<u32>,
    monthly_income_vnd: Option<String>,
}

fn parse_vnd(value: Option<String>) -> Result<Option<u64>, Box<dyn Error>> {
    value
        .map(|digits| {
            if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
                return Err("VND must be an unsigned decimal string".into());
            }
            Ok(digits.parse()?)
        })
        .transpose()
}

fn main() -> Result<(), Box<dyn Error>> {
    let wasm_path = env::args_os()
        .nth(1)
        .ok_or("usage: fintrust-score-local <scorer.wasm> < input.json")?;
    let input: Input = serde_json::from_reader(io::stdin().lock())?;
    let expense = parse_vnd(input.monthly_essential_expense_vnd)?;
    let debt = parse_vnd(input.outstanding_debt_vnd)?;
    let income = parse_vnd(input.monthly_income_vnd)?;

    let wasm = fs::read(wasm_path)?;
    let env = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    let id = env.register(wasm.as_slice(), ());
    let client = FinTrustScoreClient::new(&env, &id);
    let (status, score) = match client.try_calculate_score(
        &expense,
        &input.has_debt,
        &debt,
        &input.remaining_debt_months,
        &income,
    ) {
        Ok(Ok(Some(score))) => ("READY", Some(score)),
        Ok(Ok(None)) => ("INSUFFICIENT_DATA", None),
        Err(Ok(ScoreError::InvalidDebt)) => ("INVALID_DEBT", None),
        other => return Err(format!("Soroban invocation failed: {other:?}").into()),
    };
    println!(
        "{}",
        json!({
            "modelVersion": "FHS-DEMO-5-V1",
            "engineSource": "soroban-local",
            "status": status,
            "score": score
        })
    );
    Ok(())
}
