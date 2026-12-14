import { projectedDti } from './projected-dti.mjs';
import assert from 'node:assert/strict';
import { fingerprint, lookupFingerprint, policyProjection } from './lending-wire.mjs';

// Explicit local fixture adapter. The worker accepts it only when configured
// for fixture testing. It never publishes data to a Stellar deployment.
export function createLendingFixtureAdapter() {
  const policies = new Map();
  const revisions = new Map();
  const decisions = new Map();
  const lookupDecisions = new Map();
  const key = ref => JSON.stringify(ref);
  const decisionKey = req => req.application_ref + ':' + req.attempt;
  let evaluateCalls = 0;

  function assess(req,row,now,print,lookup) {
    let p=policies.get(key(req.policy_ref));
    if (!p && row) {
      const assigned=policyProjection(row);
      assert.deepEqual(assigned.ref,req.policy_ref);
      p=assigned.rules;
      policies.set(key(assigned.ref),p);
    }
    const s=req.snapshot;
    assert.ok(p);
    if (now < Number(s.issued_at) || now>=Number(s.expires_at)) throw Error('SNAPSHOT_EXPIRED');
    const components=['cash_flow','debt_capacity','savings','reserve','income_stability'];
    const dti=projectedDti(req,p.max_projected_dti_bps);
    if (dti?.comparison==='DATA_REQUIRED' || components.some(name=>p.component_min[name]!==null && s.component_scores[name]===null)) {
      if (!lookup) throw Error('DATA_REQUIRED');
      return {outcome:3,reasons:[],fingerprint:print,policy_ref:req.policy_ref,
        borrower_revision:s.borrower_revision,evaluated_at:String(now)};
    }
    const checks=[
      s.fts_total<p.fts_floor,
      ...components.map(name=>{
        if (p.component_min[name]===null) return false;
        return s.component_scores[name]<p.component_min[name];
      }),
      BigInt(s.current_monthly_obligation_vnd)+BigInt(s.proposed_monthly_payment_vnd)>BigInt(p.max_monthly_obligation_vnd),
      p.max_active_overdue_days!==null && s.active_overdue_days>p.max_active_overdue_days,
      p.max_late_installments!==null && s.late_installments>p.max_late_installments,
      BigInt(req.amount_vnd)<BigInt(p.min_amount_vnd)||BigInt(req.amount_vnd)>BigInt(p.max_amount_vnd),
      req.term_months<p.min_term_months || req.term_months>p.max_term_months,
      dti?.comparison==='FAIL'
    ];
    const reasons=checks.flatMap((failed,i)=>failed?[i+1]:[]);
    return {outcome:reasons.length?2:1,reasons,fingerprint:print,policy_ref:req.policy_ref,
      borrower_revision:s.borrower_revision,evaluated_at:String(now)};
  }

  return {
    deploymentRef: 'lending-fixture-v1',
    lookupDeploymentRef: 'lending-fixture-v1',
    dtiDeploymentRef: 'lending-fixture-dti-v2',
    localOnly:true,
    get evaluateCalls() { return evaluateCalls; },
    async confirmPolicy(policy) {
      const {ref,rules}=policyProjection(policy);
      const entry=key(ref);
      if (policies.has(entry)) assert.deepEqual(policies.get(entry),rules);
      else policies.set(entry,rules);
      assert.deepEqual(policies.get(entry),rules);
    },
    async syncRevision(ref,revision) {
      if (BigInt(revisions.get(ref) ?? '0') > BigInt(revision)) throw Error('REVISION_MISMATCH');
      revisions.set(ref,revision);
    },
    async readDecision(req) { return decisions.get(decisionKey(req)) ?? null; },
    async evaluate(req,row) {
      evaluateCalls += 1;
      const print = fingerprint(req);
      const existing = decisions.get(decisionKey(req));
      if (existing) {
        assert.equal(existing.fingerprint,print);
        return existing;
      }
      const now=Math.floor(Date.now()/1000);
      assert.equal(revisions.get(req.borrower_ref),req.snapshot.borrower_revision);
      const value=assess(req,row,now,print,false);
      decisions.set(decisionKey(req),value);
      return value;
    },
    async evaluateLookup(req,row,baseline=null) {
      evaluateCalls += 1;
      if (![1,2].includes(req.attempt)) throw Error('INVALID_INPUT');
      const print=lookupFingerprint(req);
      const existing=lookupDecisions.get(decisionKey(req));
      if (existing) {
        if (existing.fingerprint!==print) throw Error('DECISION_CONFLICT');
        return existing;
      }
      if (req.attempt===2) {
        if (!baseline || baseline.application_ref!==req.application_ref || baseline.attempt!==1) {
          throw Error('REVISION_NOT_FOUND');
        }
        if (baseline.borrower_ref!==req.borrower_ref) throw Error('SNAPSHOT_BORROWER_MISMATCH');
        if (key(baseline.policy_ref)!==key(req.policy_ref)) throw Error('SNAPSHOT_POLICY_MISMATCH');
        if (baseline.amount_vnd!==req.amount_vnd || baseline.term_months!==req.term_months) throw Error('INVALID_TERMS');
        if (BigInt(baseline.snapshot.borrower_revision)>=BigInt(req.snapshot.borrower_revision)) throw Error('REVISION_MISMATCH');
        const expected=lookupFingerprint(baseline);
        const first=lookupDecisions.get(decisionKey(baseline));
        if (first && first.fingerprint!==expected) throw Error('DECISION_CONFLICT');
        if (!first) lookupDecisions.set(decisionKey(baseline),
          assess(baseline,row,Number(baseline.snapshot.issued_at),expected,true));
      }
      if (key(req.snapshot.policy_ref)!==key(req.policy_ref)) throw Error('SNAPSHOT_POLICY_MISMATCH');
      if (req.snapshot.borrower_ref!==req.borrower_ref) throw Error('SNAPSHOT_BORROWER_MISMATCH');
      const value=assess(req,row,Number(req.snapshot.issued_at),print,true);
      lookupDecisions.set(decisionKey(req),value);
      return value;
    }
  };
}
