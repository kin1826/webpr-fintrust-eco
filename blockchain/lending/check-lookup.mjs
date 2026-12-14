import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLendingFixtureAdapter } from '../../services/api/src/lending-fixture-adapter.mjs';
import { createLendingSorobanLocal } from '../../services/api/src/lending-soroban-local.mjs';
import { fingerprint, lookupFingerprint, policyProjection } from '../../services/api/src/lending-wire.mjs';
import { lookupRoundDigest } from '../../services/api/src/lending-lookup-proof.mjs';

const { setup } = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url), 'utf8'));
const row = {
  package_id: 'lookup-sample-package', version_number: 1,
  min_fts: setup.policy.fts_floor, min_vnd: setup.policy.min_amount_vnd, max_vnd: setup.policy.max_amount_vnd,
  min_months: setup.policy.min_term_months, max_months: setup.policy.max_term_months,
  rules: {
    minCashFlow: 60, minRepaymentCapacity: 60, minSavings: null, minReserve: null, minIncomeStability: null,
    maxActiveOverdueDays: 0, maxLateInstallments: 1, maxMonthlyObligationVnd: 3_000_000,
  },
};
const policyRef = policyProjection(row).ref;
const base = {
  ...setup.request, policy_ref: policyRef,
  snapshot: { ...setup.request.snapshot, policy_ref: policyRef },
};
const second = {
  ...base, attempt: 2, snapshot: {
    ...base.snapshot, borrower_revision: '8', issued_at: '1796904050', expires_at: '1796904950',
    fts_total: 61,
  },
};
const missing = {
  ...base, application_ref: 'ab'.repeat(32), snapshot: {
    ...base.snapshot, component_scores: { ...base.snapshot.component_scores, debt_capacity: null },
  },
};
const recovered = { ...second, application_ref: missing.application_ref, snapshot: { ...second.snapshot, fts_total: 87 } };

assert.notEqual(lookupFingerprint(base), fingerprint(base));
const proofRound = { round:1, decision_fingerprint:lookupFingerprint(base), outcome:'CONTRACT_PASS', reason_codes:[] };
assert.notEqual(lookupRoundDigest(proofRound,Buffer.alloc(32)).toString('hex'),
  lookupRoundDigest(proofRound,Buffer.alloc(32,1)).toString('hex'));

for (const [name, adapter] of [
  ['fixture',createLendingFixtureAdapter()],
  ['Soroban',createLendingSorobanLocal(process.env)],
]) {
  await adapter.confirmPolicy(row);
  const initial = await adapter.evaluateLookup(base, row);
  assert.deepEqual([initial.outcome, initial.reasons, initial.fingerprint], [1, [], lookupFingerprint(base)]);
  assert.deepEqual(await adapter.evaluateLookup(base, row), initial);
  const worse = await adapter.evaluateLookup(second, row, base);
  assert.deepEqual([worse.outcome, worse.reasons], [2, [1]]);
  assert.equal((await adapter.evaluateLookup(missing, row)).outcome, 3);
  assert.equal((await adapter.evaluateLookup(recovered, row, missing)).outcome, 1);
  const fresh = name === 'fixture' ? createLendingFixtureAdapter() : createLendingSorobanLocal(process.env);
  await assert.rejects(fresh.evaluateLookup({ ...second, snapshot: base.snapshot }, row, base), /REVISION_MISMATCH/);
  await assert.rejects(fresh.evaluateLookup({ ...second, term_months: 8 }, row, base), /INVALID_TERMS/);
  await assert.rejects(fresh.evaluateLookup({ ...second, attempt: 3 }, row), /INVALID_INPUT/);
  console.log(`PASS ${name} lookup rounds, replay, DATA_REQUIRED, policy context and genuine FTS decline`);
}
