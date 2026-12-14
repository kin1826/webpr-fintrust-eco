import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { xdr, scValToNative } from '@stellar/stellar-sdk';

const ref = value => {
  assert.match(value, /^[0-9a-f]{64}$/);
  return Buffer.from(value, 'hex');
};
export const u32 = value => {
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
export const u64 = value => xdr.ScVal.scvU64(xdr.Uint64.fromString(unsigned(value).toString()));
export const bytes = value => xdr.ScVal.scvBytes(ref(value));
const optionalU64 = value => value === null ? xdr.ScVal.scvVoid() : u64(value);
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
// Preserve the deployed v1 symbols and byte-for-byte XDR when the API uses FTS.
const encodeComponents = struct({
  cash_flow: optionalU32, debt_capacity: optionalU32, income_stability: optionalU32,
  reserve: optionalU32, savings: optionalU32
});
const encodeBasePolicy = struct({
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
const encodeBaseRequest = struct({
  amount_vnd: u64, application_ref: bytes, attempt: u32, borrower_ref: bytes,
  policy_ref: encodePolicyRef, snapshot: encodeSnapshot, term_months: u32
});
const encodeDtiPolicy = struct({ base:encodeBasePolicy, max_projected_dti_bps:u32 });
const encodeDtiRequest = struct({ base:encodeBaseRequest, verified_income_six_month_total_vnd:optionalU64 },
  { verified_income_six_month_total_vnd:'verified_income_6m_total_vnd' });

export const hasDtiPolicy = row => row.rules?.maxProjectedDtiBps != null;
export const hasDtiRequest = request => Object.hasOwn(request,'verified_income_six_month_total_vnd');
export const encodePolicy = ({max_projected_dti_bps,...base}) => max_projected_dti_bps == null
  ? encodeBasePolicy(base) : encodeDtiPolicy({base,max_projected_dti_bps});
export const encodeRequest = request => {
  if (!hasDtiRequest(request)) return encodeBaseRequest(request);
  const {verified_income_six_month_total_vnd,...base}=request;
  return encodeDtiRequest({base,verified_income_six_month_total_vnd});
};
const encodeDecision = struct({
  borrower_revision: u64, evaluated_at: u64, fingerprint: bytes,
  outcome: u32, policy_ref: encodePolicyRef, reasons: reasons => xdr.ScVal.scvVec(reasons.map(u32))
});

const hash = (domain, ...parts) => createHash('sha256').update(Buffer.concat([
  Buffer.from(domain + '\0', 'ascii'), ...parts
])).digest('hex');
export const fingerprint = request => hash('fintrust/lending-rules-v1/evaluate', encodeRequest(request).toXDR());

export const lookupFingerprint = request => hash(hasDtiRequest(request)
  ? 'fintrust/lending-rules-v2/evaluate-lookup' : 'fintrust/lending-rules-v1/evaluate-lookup',encodeRequest(request).toXDR());

export function decodeReceipt(base64, { lookup = false } = {}) {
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
  assert.ok(decision.outcome === 1 || decision.outcome === 2 || (lookup && decision.outcome === 3), 'unknown outcome');
  assert.equal(decision.reasons.length === 0, decision.outcome !== 2);
  assert.ok(decision.reasons.every((reason, index, reasons) =>
    reason >= 1 && reason < reasonCodes.length && (index === 0 || reason > reasons[index - 1])));
  return decision;
}

export const reasonCodes = [
  null,'FTS_FLOOR','CASH_FLOW','REPAYMENT_CAPACITY','SAVINGS','RESERVE','INCOME_STABILITY',
  'PROJECTED_OBLIGATION','ACTIVE_OVERDUE','LATE_HISTORY','AMOUNT','TERM','PROJECTED_DTI'
];
export const lendingErrorCodes = [
  null,'INVALID_POLICY','POLICY_CONFLICT','POLICY_NOT_FOUND','INVALID_TERMS','INVALID_INPUT',
  'SNAPSHOT_POLICY_MISMATCH','SNAPSHOT_BORROWER_MISMATCH','REVISION_NOT_FOUND','REVISION_MISMATCH',
  'INVALID_SNAPSHOT_WINDOW','SNAPSHOT_NOT_YET_VALID','SNAPSHOT_EXPIRED','DATA_REQUIRED','DECISION_CONFLICT'
];

export function opaqueRef(namespace,id) {
  return hash('fintrust/lending-demo/ref/v1/'+namespace,Buffer.from(id,'utf8'));
}

export function policyProjection(policy) {
  const r=policy.rules;
  return {
    ref:{policy_id:opaqueRef('policy',policy.package_id),policy_version:policy.version_number},
    rules:{
      component_min:{cash_flow:r.minCashFlow,debt_capacity:r.minRepaymentCapacity,savings:r.minSavings,
        reserve:r.minReserve,income_stability:r.minIncomeStability},
      fts_floor:policy.min_fts,max_active_overdue_days:r.maxActiveOverdueDays,max_late_installments:r.maxLateInstallments,
      max_monthly_obligation_vnd:String(r.maxMonthlyObligationVnd),min_amount_vnd:String(policy.min_vnd),
      max_amount_vnd:String(policy.max_vnd),min_term_months:policy.min_months,max_term_months:policy.max_months,rules_version:1,
      ...(hasDtiPolicy(policy) ? {max_projected_dti_bps:r.maxProjectedDtiBps} : {})
    }
  };
}
