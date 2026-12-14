import { financialComponents } from './score-engine-fts.mjs';
import { first } from './phase04-db.mjs';

export async function readWorkflowEvidence(db, id, checksFor) {
  const { rows: rounds } = await db.query(`
    WITH reviewed AS (
      SELECT application_id,round,created_at,fts,outcome,borrower_id,borrower_revision,reason_codes,policy_id
      FROM fintrust.lending_lookup_rounds WHERE application_id=$1
      UNION ALL
      SELECT s.application_id,e.attempt,to_timestamp((e.decision->>'evaluated_at')::bigint),
        (e.request->'snapshot'->>'fts_total')::smallint,
        CASE e.decision->>'outcome' WHEN '1' THEN 'CONTRACT_PASS' WHEN '2' THEN 'CONTRACT_FAIL' ELSE 'DATA_REQUIRED' END,
        s.borrower_id,s.borrower_revision,s.reason_codes,s.policy_id
      FROM fintrust.lending_application_states s JOIN fintrust.lending_evaluation_attempts e ON e.application_id=s.application_id
      WHERE s.application_id=$1 AND e.decision->>'borrower_revision'=s.borrower_revision::text
        AND e.decision->>'fingerprint'=e.fingerprint
        AND NOT EXISTS (SELECT 1 FROM fintrust.lending_lookup_rounds l WHERE l.application_id=s.application_id)
    )
    SELECT r.round,r.created_at,r.fts,r.outcome,r.borrower_revision,r.reason_codes,e.request,e.decision,e.deployment_ref,
      p.min_fts AS policy_floor,p.rules AS policy_rules,v.min_vnd,v.max_vnd,v.min_months,v.max_months,
      f.cash_flow_score,f.repayment_capacity_score,f.savings_score,f.reserve_score,f.income_stability_score,
      f.model_version,f.lookup_components,f.fts_metrics,f.fts_inputs,f.recorded_at,b.name AS linked_bank,
      fs.synthetic_inputs->>'monthlyIncomeVnd' AS income,fs.synthetic_inputs->>'monthlyEssentialExpenseVnd' AS expenses,
      f.monthly_obligation_vnd,f.outstanding_vnd,bp.digest,bp.network,bp.status AS proof_status,bp.contract_id,bp.tx_hash,bp.ledger,bp.confirmed_at
    FROM reviewed r
    JOIN fintrust.lending_evaluation_attempts e ON (e.application_id,e.attempt)=(r.application_id,r.round)
    JOIN fintrust.lending_policies p ON p.id=r.policy_id
    JOIN fintrust.package_versions v ON v.id=p.package_version_id
    JOIN fintrust.lending_financial_states f ON (f.borrower_id,f.revision)=(r.borrower_id,r.borrower_revision)
    JOIN fintrust.financial_snapshots fs ON fs.id=f.bank_snapshot_id
    LEFT JOIN fintrust.bank_accounts ba ON ba.id=fs.bank_account_id
    LEFT JOIN fintrust.demo_bank_accounts dba ON dba.ref=ba.demo_account_ref
    LEFT JOIN fintrust.demo_banks b ON b.code=dba.bank_code
    LEFT JOIN fintrust.blockchain_proofs bp ON (bp.application_id,bp.lookup_round)=(r.application_id,r.round)
    WHERE r.application_id=$1 ORDER BY r.round`, [id]);
  const { rows: events } = await db.query(`
    SELECT id,phase,status,"occurredAt","label" FROM (
      SELECT 'payment-'||p.id AS id,'PAYMENT' AS phase,p.status,
        coalesce(p.confirmed_at,p.failed_at,p.attempted_at) AS "occurredAt",
        CASE p.kind WHEN 'MANUAL' THEN 'Thanh toán thủ công' WHEN 'AUTOPAY' THEN 'Thanh toán AutoPay' ELSE 'Phí AutoPay' END AS "label"
      FROM fintrust.lending_payments p WHERE p.application_id=$1
      UNION ALL
      SELECT 'reminder-'||r.id,'PAYMENT',r.code,r.created_at,
        CASE WHEN r.code='LATE' THEN 'Ghi nhận quá hạn' ELSE 'Nhắc thanh toán' END
      FROM fintrust.lending_reminders r WHERE r.application_id=$1
      UNION ALL
      SELECT 'autopay-on', 'PAYMENT','ACTIVE',a.authorized_at,'Kích hoạt AutoPay'
      FROM fintrust.lending_autopay_agreements a JOIN fintrust.lending_loans l ON l.id=a.loan_id
      WHERE l.application_id=$1 AND a.authorized_at IS NOT NULL
      UNION ALL
      SELECT 'autopay-off', 'PAYMENT','CANCELLED',a.cancelled_at,'Hủy AutoPay'
      FROM fintrust.lending_autopay_agreements a JOIN fintrust.lending_loans l ON l.id=a.loan_id
      WHERE l.application_id=$1 AND a.cancelled_at IS NOT NULL
      UNION ALL
      SELECT 'commission','PAYMENT',c.status,c.updated_at,'Ghi nhận hoa hồng'
      FROM fintrust.lending_commissions c WHERE c.application_id=$1
    ) history ORDER BY "occurredAt" DESC,id LIMIT 240`, [id]);
  const ai = await first(db,`SELECT status,created_at,completed_at,narrative->>'narrativeModel' AS model
    FROM fintrust.lending_assessment_ai_jobs WHERE application_id=$1`, [id]);
  const initial = rounds[0] ?? await first(db,`
    SELECT f.revision AS borrower_revision, f.fts_total AS fts,f.cash_flow_score,f.repayment_capacity_score,
      f.savings_score,f.reserve_score,f.income_stability_score,f.model_version,f.lookup_components,f.fts_metrics,f.fts_inputs,
      f.recorded_at,b.name AS linked_bank,
      fs.synthetic_inputs->>'monthlyIncomeVnd' AS income,fs.synthetic_inputs->>'monthlyEssentialExpenseVnd' AS expenses,
      f.monthly_obligation_vnd,f.outstanding_vnd
    FROM fintrust.lending_application_states s
    JOIN fintrust.lending_financial_states f ON (f.borrower_id,f.revision)=(s.borrower_id,s.borrower_revision)
    JOIN fintrust.financial_snapshots fs ON fs.id=f.bank_snapshot_id
    LEFT JOIN fintrust.bank_accounts ba ON ba.id=fs.bank_account_id
    LEFT JOIN fintrust.demo_bank_accounts dba ON dba.ref=ba.demo_account_ref
    LEFT JOIN fintrust.demo_banks b ON b.code=dba.bank_code
    WHERE s.application_id=$1 AND f.lookup_request_id IS NULL`,[id]);
  return {
    linkedBank: initial?.linked_bank ?? null,
    baseline: initial ? { income:initial.income, expenses:initial.expenses,
      monthlyObligation:initial.monthly_obligation_vnd, outstandingDebt:initial.outstanding_vnd,
      revision:initial.borrower_revision, fts:initial.fts, occurredAt:initial.recorded_at,
      modelVersion:initial.model_version, windowEndMonth:initial.fts_inputs?.windowEndMonth??null,
      metrics:initial.fts_metrics, ...financialComponents(initial) } : null,
    rounds: rounds.map(row => ({
      round:row.round, occurredAt:row.created_at, snapshotAt:row.recorded_at, fts:row.fts,
      outcome:row.outcome, revision:row.borrower_revision,
      checks: checksFor(row,row,row.outcome==='DATA_REQUIRED'?'DATA_REQUIRED':row.outcome.replace('CONTRACT_','')),
      proof: row.network ? { status:row.proof_status, network:row.network, contractId:row.contract_id, txHash:row.tx_hash,
        ledger:row.ledger, confirmedAt:row.confirmed_at, digest:row.digest?.toString('hex') ?? null } : null,
      modelVersion:row.model_version, metrics:row.fts_metrics,
      components:financialComponents(row),
      execution:row.decision?.evidence ?? {network:row.deployment_ref.startsWith('soroban-local:')?'local':'mock'},
    })),
    events,
    ai: ai ? { status:ai.status, startedAt:ai.created_at, completedAt:ai.completed_at, model:ai.model } : null,
  };
}
