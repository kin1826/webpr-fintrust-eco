import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sdkRoot = process.env.FINTRUST_LENDING_SDK_ROOT;
assert.ok(!sdkRoot || isAbsolute(sdkRoot), 'FINTRUST_LENDING_SDK_ROOT must be absolute');
const require = createRequire(sdkRoot ? join(sdkRoot, 'package.json') : import.meta.url);
const { xdr, scValToNative } = require('@stellar/stellar-sdk');

const ref = value => {
  assert.match(value, /^[0-9a-f]{64}$/);
  return Buffer.from(value, 'hex');
};
const u32 = value => {
  assert.ok(Number.isInteger(value) && value >= 0 && value <= 0xffffffff);
  return xdr.ScVal.scvU32(value);
};
const unsigned = value => {
  assert.equal(typeof value, 'string');
  assert.match(value, /^(0|[1-9][0-9]{0,19})$/);
  const number = BigInt(value);
  assert.ok(number <= 0xffffffffffffffffn);
  return number;
};
const u64 = value => xdr.ScVal.scvU64(xdr.Uint64.fromString(unsigned(value).toString()));
const bytes = value => xdr.ScVal.scvBytes(ref(value));
const optionalU32 = value => value === null ? xdr.ScVal.scvVoid() : u32(value);

function struct(fields, wireNames = {}) {
  const keyOnWire = key => wireNames[key] ?? key;
  const keys = Object.keys(fields).sort();
  const wireKeys = [...keys].sort((a, b) => keyOnWire(a) < keyOnWire(b) ? -1 : 1);
  return value => {
    assert.deepEqual(Object.keys(value).sort(), keys);
    return xdr.ScVal.scvMap(wireKeys.map(key => new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol(keyOnWire(key)),
      val: fields[key](value[key])
    })));
  };
}

export const encodePolicyRef = struct({ policy_id: bytes, policy_version: u32 });
const encodeComponents = struct({
  cash_flow: optionalU32, debt_capacity: optionalU32, income_stability: optionalU32,
  reserve: optionalU32, savings: optionalU32
});
export const encodePolicy = struct({
  component_min: encodeComponents, fts_floor: u32, max_active_overdue_days: optionalU32,
  max_amount_vnd: u64, max_late_installments: optionalU32, max_monthly_obligation_vnd: u64,
  max_term_months: u32, min_amount_vnd: u64, min_term_months: u32, rules_version: u32
}, { fts_floor: 'fhs_floor' });
const encodeSnapshot = struct({
  active_overdue_days: u32, borrower_ref: bytes, borrower_revision: u64,
  component_scores: encodeComponents, current_monthly_obligation_vnd: u64,
  expires_at: u64, fts_total: u32, issued_at: u64, late_installments: u32,
  outstanding_debt_vnd: u64, policy_ref: encodePolicyRef, proposed_monthly_payment_vnd: u64
}, { fts_total: 'fhs_total' });
export const encodeRequest = struct({
  amount_vnd: u64, application_ref: bytes, attempt: u32, borrower_ref: bytes,
  policy_ref: encodePolicyRef, snapshot: encodeSnapshot, term_months: u32
});
const encodeDecision = struct({
  borrower_revision: u64, evaluated_at: u64, fingerprint: bytes,
  outcome: u32, policy_ref: encodePolicyRef, reasons: reasons => xdr.ScVal.scvVec(reasons.map(u32))
});

const hash = (domain, ...parts) => createHash('sha256').update(Buffer.concat([
  Buffer.from(domain + '\0', 'ascii'), ...parts
])).digest('hex');
export const fingerprint = request => hash('fintrust/lending-rules-v1/evaluate', encodeRequest(request).toXDR());

export function decodeReceipt(base64) {
  const value = xdr.ScVal.fromXDR(base64, 'base64');
  if (value.type === 'scvVoid') return { missing: true };
  if (value.type === 'scvError') {
    const error = value.error;
    return error.type === 'sceContract'
      ? { contract_error: error.contractCode }
      : { host_error: error.type };
  }
  assert.equal(value.type, 'scvMap');
  const native = scValToNative(value);
  const decision = {
    borrower_revision: native.borrower_revision.toString(),
    evaluated_at: native.evaluated_at.toString(),
    fingerprint: Buffer.from(native.fingerprint).toString('hex'),
    outcome: native.outcome,
    policy_ref: {
      policy_id: Buffer.from(native.policy_ref.policy_id).toString('hex'),
      policy_version: native.policy_ref.policy_version
    },
    reasons: native.reasons
  };
  assert.equal(encodeDecision(decision).toXDR('base64'), base64, 'unexpected Decision shape or type');
  assert.ok(decision.outcome === 1 || decision.outcome === 2, 'unknown outcome');
  assert.equal(decision.reasons.length === 0, decision.outcome === 1);
  assert.ok(decision.reasons.every((reason, index, reasons) =>
    reason >= 1 && reason <= 11 && (index === 0 || reason > reasons[index - 1])));
  return decision;
}

export function applyPatch(original, patch = {}) {
  const value = { ...original };
  for (const [key, field] of Object.entries(patch)) {
    assert.ok(Object.hasOwn(value, key), 'unknown vector patch key ' + key);
    value[key] = field && typeof field === 'object' ? applyPatch(value[key], field) : field;
  }
  return value;
}

function unsignedBytes(number, width) {
  const value = Buffer.alloc(width);
  if (width === 8) value.writeBigUInt64BE(unsigned(number));
  else value.writeUInt32BE(u32(number).u32);
  return value;
}

function buildProofOutputs({ disbursement, overdue_day: overdue }) {
  const day = overdue.business_day;
  assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(day + 'T00:00:00Z').toISOString().slice(0, 10), day);
  const date = Buffer.from(day, 'ascii');
  const payout = ref(disbursement.payout_ref);
  const installment = ref(overdue.installment_ref);
  return {
    disbursement: {
      proof_ref: hash('fintrust/proof/disbursement/ref/v1', payout),
      digest: hash('fintrust/proof/disbursement/digest/v1', payout, ref(disbursement.application_ref),
        ref(disbursement.loan_ref), unsignedBytes(disbursement.actual_amount_vnd, 8),
        unsignedBytes(disbursement.confirmed_at, 8))
    },
    overdue_day: {
      proof_ref: hash('fintrust/proof/overdue-day/ref/v1', installment, date),
      digest: hash('fintrust/proof/overdue-day/digest/v1', installment, ref(overdue.loan_ref), date,
        unsignedBytes(overdue.overdue_days, 4), unsignedBytes(overdue.overdue_amount_vnd, 8))
    }
  };
}

function localCall(functionName, args, auth, ledgerTime) {
  return { function: functionName, args: args.map(arg => arg.toXDR('base64')), auth, ledger_time: ledgerTime };
}

function assertLocalWasm({ setup, cases, wire }) {
  const target = fileURLToPath(new URL('../target/', import.meta.url));
  const runner = process.env.FINTRUST_LENDING_RUNNER || join(target, 'debug/fintrust-lending-local');
  const wasm = process.env.FINTRUST_LENDING_WASM || join(target, 'wasm32v1-none/release/fintrust_lending.wasm');
  let checkedCalls = 0;
  for (const { id, steps } of cases) {
    const register = localCall('register_policy', [
      encodePolicyRef(setup.policy_ref), encodePolicy(setup.policy),
    ], 'policy_writer', setup.ledger_time);
    const sync = localCall('sync_borrower_revision', [
      bytes(setup.borrower_ref), u64(setup.borrower_revision),
    ], 'revision_writer');
    const calls = steps.map(step => {
      const { call, auth, ledger_time: time } = step;
      switch (call) {
        case 'evaluate':
          return localCall(call, [encodeRequest(applyPatch(setup.request, step.patch))], auth ?? 'evaluator', time);
        case 'get_decision':
          return localCall(call, [bytes(setup.request.application_ref), u32(step.attempt ?? setup.request.attempt)], null, time);
        case 'get_policy':
          return localCall(call, [encodePolicyRef(applyPatch(setup.policy_ref, step.policy_ref))], null, time);
        case 'get_borrower_revision':
          return localCall(call, [bytes(step.borrower_ref ?? setup.borrower_ref)], null, time);
        case 'register_policy':
          return localCall(call, [encodePolicyRef(applyPatch(setup.policy_ref, step.policy_ref)),
            encodePolicy(applyPatch(setup.policy, step.policy))], auth ?? 'policy_writer', time);
        case 'sync_borrower_revision':
          return localCall(call, [bytes(setup.borrower_ref), u64(step.revision)], auth ?? 'revision_writer', time);
        default:
          assert.fail('unknown vector call ' + call);
      }
    });
    const receipts = JSON.parse(execFileSync(runner, [wasm], {
      input: JSON.stringify([register, sync, ...calls]), encoding: 'utf8', timeout: 5000,
    }));
    assert.equal(receipts.length, steps.length + 2, id);
    for (const receipt of receipts.slice(0, 2)) {
      assert.deepEqual(decodeReceipt(receipt.result_xdr), { missing: true }, id + ' setup');
      assert.deepEqual(receipt.events_xdr, []);
    }

    let time = setup.ledger_time;
    const decisions = new Map();
    for (const [index, step] of steps.entries()) {
      const label = id + ' step ' + (index + 1);
      const { result_xdr: result, events_xdr: events } = receipts[index + 2];
      const { expected } = step;
      time = step.ledger_time ?? time;
      assert.equal(events.length, expected.new_events, label);
      if (step.call === 'get_policy') {
        const expectedXdr = expected.policy
          ? encodePolicy(applyPatch(setup.policy, expected.policy)).toXDR('base64')
          : xdr.ScVal.scvVoid().toXDR('base64');
        assert.equal(result, expectedXdr, label);
      } else if (step.call === 'get_borrower_revision') {
        const expectedXdr = expected.revision
          ? u64(expected.revision).toXDR('base64')
          : xdr.ScVal.scvVoid().toXDR('base64');
        assert.equal(result, expectedXdr, label);
      } else if (expected.ok) {
        assert.deepEqual(decodeReceipt(result), { missing: true }, label);
      } else if (expected.host_error) {
        assert.deepEqual(decodeReceipt(result), { host_error: 'sceAuth' }, label);
      } else if (expected.contract_error) {
        assert.deepEqual(decodeReceipt(result), { contract_error: expected.contract_error }, label);
        if (expected.contract_error === wire.error.expected.contract_error) {
          assert.equal(result, wire.error.xdr, label);
        }
      } else if (step.call === 'get_decision') {
        assert.deepEqual(decodeReceipt(result), expected.found
          ? decisions.get(step.attempt ?? setup.request.attempt) : { missing: true }, label);
      } else {
        const request = applyPatch(setup.request, step.patch);
        const decision = decodeReceipt(result);
        assert.deepEqual(decision, expected.repeat ? decisions.get(request.attempt) : {
          borrower_revision: request.snapshot.borrower_revision,
          evaluated_at: time,
          fingerprint: fingerprint(request),
          outcome: expected.outcome,
          policy_ref: request.policy_ref,
          reasons: expected.reasons,
        }, label);
        decisions.set(request.attempt, decision);
        if (id === 'exact-fts-floor') assert.equal(result, wire.pass.xdr, label);
        if (id === 'below-fts-floor-direct') assert.equal(result, wire.fail.xdr, label);
        for (const encoded of events) {
          const event = xdr.ContractEvent.fromXDR(encoded, 'base64').toJSON();
          const { topics, data } = event.body.v0;
          assert.equal(event.type, 'contract', label);
          assert.ok(event.contractId ?? event.contract_id, label);
          assert.deepEqual(topics, [
            xdr.ScVal.scvSymbol('decision_recorded'), bytes(request.application_ref), u32(request.attempt),
          ].map(topic => topic.toJSON()), label);
          assert.deepEqual(data, xdr.ScVal.fromXDR(result, 'base64').toJSON(), label);
        }
      }
      checkedCalls += 1;
    }
  }
  console.log(`Local Soroban WASM: ${cases.length} sequences, ${checkedCalls} calls, XDR results and event assertions passed`);
}

function assertVectors() {
  const vectors = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url)));
  const { setup } = vectors;
  assert.equal(vectors.abi, 'lending-rules-v1');
  assert.equal(encodeRequest(setup.request).toXDR('base64'), vectors.wire.request_xdr);
  assert.equal(fingerprint(setup.request), vectors.wire.fingerprint);
  const reverseOrder = Object.fromEntries(Object.entries(setup.request).reverse());
  assert.equal(fingerprint(reverseOrder), vectors.wire.fingerprint);
  assert.notEqual(fingerprint(applyPatch(setup.request, { term_months: 7 })), vectors.wire.fingerprint);
  const ids = new Set();
  let wireCalls = 0;
  for (const test of vectors.cases) {
    assert.ok(!ids.has(test.id));
    ids.add(test.id);
    for (const step of test.steps) {
      switch (step.call) {
        case 'evaluate':
          encodeRequest(applyPatch(setup.request, step.patch));
          break;
        case 'register_policy':
          encodePolicyRef(applyPatch(setup.policy_ref, step.policy_ref));
          encodePolicy(applyPatch(setup.policy, step.policy));
          break;
        case 'sync_borrower_revision':
          bytes(setup.borrower_ref);
          u64(step.revision);
          break;
        case 'get_policy':
          encodePolicyRef(applyPatch(setup.policy_ref, step.policy_ref));
          break;
        case 'get_borrower_revision':
          bytes(step.borrower_ref ?? setup.borrower_ref);
          break;
        case 'get_decision':
          bytes(setup.request.application_ref);
          u32(step.attempt ?? setup.request.attempt);
          break;
        default:
          assert.fail('unknown vector call ' + step.call);
      }
      wireCalls += 1;
    }
  }

  for (const id of ['pass', 'fail', 'error', 'missing']) {
    const sample = vectors.wire[id];
    assert.deepEqual(decodeReceipt(sample.xdr), sample.expected);
  }
  assert.deepEqual(buildProofOutputs(vectors.proofs), vectors.proof_hashes);
  console.log(`Wire check: ${vectors.cases.length} sequences, ${wireCalls} calls, PASS/FAIL/contract error/void decoded, 2 proof hashes matched`);
  if (process.argv.includes('--wasm')) assertLocalWasm(vectors);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assertVectors();
}
