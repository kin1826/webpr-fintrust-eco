import assert from 'node:assert/strict';
import { fingerprint, policyProjection } from './lending-wire.mjs';

// Explicit local fixture adapter. The worker accepts it only when configured
// for fixture testing. It never publishes data to a Stellar deployment.
export function createLendingFixtureAdapter() {
  const policies = new Map();
  const revisions = new Map();
  const decisions = new Map();
  const key = ref => JSON.stringify(ref);
  const decisionKey = req => req.application_ref + ':' + req.attempt;
  let evaluateCalls = 0;
  return {
    deploymentRef: 'lending-fixture-v1',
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
      let p=policies.get(key(req.policy_ref));
      if (!p && row) {
        const assigned=policyProjection(row);
        assert.deepEqual(assigned.ref,req.policy_ref);
        p=assigned.rules;
        policies.set(key(assigned.ref),p);
      }
      const s=req.snapshot;
      const now=Math.floor(Date.now()/1000);
      assert.ok(p && revisions.get(req.borrower_ref)===s.borrower_revision);
      if (now < Number(s.issued_at) || now>=Number(s.expires_at)) throw Error('SNAPSHOT_EXPIRED');
      const checks=[
        s.fhs_total<p.fhs_floor,
        ...['cash_flow','debt_capacity','savings','reserve','income_stability'].map(name=>{
          if (p.component_min[name]===null) return false;
          if (s.component_scores[name]===null) throw Error('DATA_REQUIRED');
          return s.component_scores[name]<p.component_min[name];
        }),
        BigInt(s.current_monthly_obligation_vnd)+BigInt(s.proposed_monthly_payment_vnd)>BigInt(p.max_monthly_obligation_vnd),
        p.max_active_overdue_days!==null && s.active_overdue_days>p.max_active_overdue_days,
        p.max_late_installments!==null && s.late_installments>p.max_late_installments,
        BigInt(req.amount_vnd)<BigInt(p.min_amount_vnd)||BigInt(req.amount_vnd)>BigInt(p.max_amount_vnd),
        req.term_months<p.min_term_months || req.term_months>p.max_term_months
      ];
      const reasons=checks.flatMap((failed,i)=>failed?[i+1]:[]);
      const value={outcome:reasons.length?2:1,reasons,fingerprint:print,policy_ref:req.policy_ref,
        borrower_revision:s.borrower_revision,evaluated_at:String(now)};
      decisions.set(decisionKey(req),value);
      return value;
    }
  };
}
