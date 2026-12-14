import { projectedDti, verifiedIncomeTotal } from './projected-dti.mjs';
import { financialComponents } from './score-engine-fts.mjs';
import { assessmentNarrative, assessmentPdf, assessmentTemplateVersion } from './assessment-template.mjs';
import assert from 'node:assert/strict';
import { audit, first, transaction } from './phase04-db.mjs';
import { lendingReportTemplateVersion, renderLendingReport } from './lending-report-demo.mjs';
import { notifyLendingEvent } from './application-inbox-v02.mjs';
import { authorizeLendingBank } from './lending-terms.mjs';
import { createAutomaticLookup, pendingLookup } from './lending-lookup.mjs';
import { createLookupFinancialSnapshot } from './lending-lookup-financial.mjs';
import { encodeRequest, fingerprint, hasDtiPolicy, lookupFingerprint, opaqueRef, policyProjection, reasonCodes } from './lending-wire.mjs';

async function claim(pool) {
  return transaction(pool,db=>first(db,`WITH next AS (
    SELECT application_id FROM fintrust.lending_review_jobs
    WHERE completed_at IS NULL AND available_at<=clock_timestamp()
      AND (lease_expires_at IS NULL OR lease_expires_at<=clock_timestamp())
    ORDER BY available_at,application_id FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE fintrust.lending_review_jobs j SET lease_token=gen_random_uuid(),
      lease_expires_at=clock_timestamp()+interval '1 minute',attempts=attempts+1
    FROM next WHERE j.application_id=next.application_id RETURNING j.*`));
}

const currentLease = (db,job) => first(db,`SELECT 1 FROM fintrust.lending_review_jobs
  WHERE application_id=$1 AND lease_token=$2 AND lease_expires_at>clock_timestamp() FOR UPDATE`,
[job.application_id,job.lease_token]);

function requestFor(row,round=1) {
  const borrowerRef=opaqueRef('borrower',row.borrower_id);
  const {ref}=policyProjection(row);
  const components=financialComponents(row);
  return { application_ref:opaqueRef('application',row.application_id),attempt:round,borrower_ref:borrowerRef,
    policy_ref:ref,amount_vnd:String(row.amount_vnd),term_months:row.term_months,
    ...(hasDtiPolicy(row) ? {verified_income_six_month_total_vnd:verifiedIncomeTotal(row.fts_inputs)} : {}),
    snapshot:{
      borrower_ref:borrowerRef,borrower_revision:String(row.borrower_revision),policy_ref:ref,
      issued_at:String(Math.floor(row.snapshot_issued_at.getTime()/1000)),
      expires_at:String(Math.floor(row.snapshot_expires_at.getTime()/1000)),
      fts_total:row.fts_total,
      component_scores:{cash_flow:components.cashFlow,debt_capacity:components.repaymentCapacity,
        savings:components.savings,reserve:components.reserve,income_stability:components.incomeStability},
      outstanding_debt_vnd:String(row.outstanding_vnd),current_monthly_obligation_vnd:String(row.monthly_obligation_vnd),
      proposed_monthly_payment_vnd:String(row.proposed_monthly_payment_vnd),
      active_overdue_days:Number(row.active_overdue_days),late_installments:Number(row.late_installments)
    }
  };
}

function storeAttempt(db,id,deployment,request,requestFingerprint=fingerprint) {
  return first(db,`INSERT INTO fintrust.lending_evaluation_attempts
    (application_id,attempt,deployment_ref,request,request_xdr,fingerprint)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
  [id,request.attempt,deployment,request,encodeRequest(request).toXDR(),requestFingerprint(request)]);
}

function renewLocalAttempt(pool,job,previous) {
  return transaction(pool,async db=>{
    if (!(await currentLease(db,job))) return null;
    const lease = await first(db,`SELECT
        floor(extract(epoch FROM statement_timestamp()))::bigint AS issued_at,
        floor(extract(epoch FROM least(bc.expires_at,ac.expires_at,sc.expires_at,
          date_trunc('second',statement_timestamp())+interval '900 seconds')))::bigint AS expires_at
      FROM fintrust.lending_application_states app
      JOIN fintrust.applications a ON a.id=app.application_id
      JOIN fintrust.borrowers b ON b.user_id=app.borrower_id
      JOIN fintrust.lending_financial_states f ON (f.borrower_id,f.revision)=(app.borrower_id,app.borrower_revision)
      JOIN fintrust.financial_snapshots s ON s.id=f.bank_snapshot_id
      JOIN fintrust.bank_accounts bank ON bank.id=s.bank_account_id AND bank.linked
      JOIN fintrust.consents bc ON bc.id=s.bank_read_consent_id AND bc.revoked_at IS NULL
      JOIN fintrust.consents ac ON ac.id=a.assessment_consent_id AND ac.revoked_at IS NULL
      JOIN fintrust.consents sc ON sc.id=a.sharing_consent_id AND sc.revoked_at IS NULL
      WHERE app.application_id=$1 AND b.identity_status='VERIFIED'
        AND NOT EXISTS (SELECT 1 FROM fintrust.lending_financial_states newer
          WHERE newer.borrower_id=app.borrower_id AND newer.revision>app.borrower_revision)
      FOR SHARE OF b`, [job.application_id]);
    if (!lease || BigInt(lease.expires_at)<=BigInt(lease.issued_at)) throw Error('DATA_REQUIRED');
    const request = {
      ...previous.request, attempt:previous.attempt+1,
      snapshot:{ ...previous.request.snapshot,issued_at:lease.issued_at,expires_at:lease.expires_at }
    };
    return storeAttempt(db,job.application_id,previous.deployment_ref,request);
  });
}

async function evaluate(pool,job,row,adapter) {
  if (!adapter || hasDtiPolicy(row) || adapter.deploymentRef!==row.deployment_ref) throw Error('DEPLOYMENT_UNAVAILABLE');
  let attempt = await transaction(pool,async db=>{
    if (!(await currentLease(db,job))) return null;
    await db.query(`UPDATE fintrust.lending_application_states SET processing_status='EVALUATING'
      WHERE application_id=$1`,[row.application_id]);
    const previous = await first(db,`SELECT * FROM fintrust.lending_evaluation_attempts
      WHERE application_id=$1 ORDER BY attempt DESC LIMIT 1`, [job.application_id]);
    return previous ?? storeAttempt(db,row.application_id,adapter.deploymentRef,requestFor(row));
  });
  if (!attempt) return null;
  assert.equal(attempt.deployment_ref,adapter.deploymentRef);
  let req=attempt.request;
  assert.equal(attempt.fingerprint,fingerprint(req));
  let result=await adapter.readDecision(req);
  if (!result) {
    if (Date.now()>=Number(req.snapshot.expires_at)*1000) {
      // Local execution has no pending network envelope. A network adapter
      // keeps this disabled until it can prove the old attempt cannot land.
      if (!adapter.localOnly) throw Error('SNAPSHOT_RECONCILIATION_REQUIRED');
      attempt = await renewLocalAttempt(pool,job,attempt);
      if (!attempt) return null;
      req=attempt.request;
    }
    await adapter.syncRevision(req.borrower_ref,req.snapshot.borrower_revision);
    await adapter.evaluate(req,row);
    result=await adapter.readDecision(req);
  }
  assert.equal(result?.fingerprint,attempt.fingerprint);
  assert.deepEqual(result.policy_ref,req.policy_ref);
  assert.equal(result.borrower_revision,req.snapshot.borrower_revision);
  assert.ok([1,2].includes(result.outcome) && Array.isArray(result.reasons));
  assert.equal(result.reasons.length===0,result.outcome===1);
  assert.ok(result.reasons.every((reason,i)=>reason>0 && reasonCodes[reason] && (!i||reason>result.reasons[i-1])));
  return {attempt:attempt.attempt,outcome:result.outcome===1?'CONTRACT_PASS':'CONTRACT_FAIL',
    reasons:result.reasons.map(i=>reasonCodes[i]),result};
}

function releaseLookupJob(db, applicationId, delaySeconds=0) {
  return db.query(`UPDATE fintrust.lending_review_jobs SET available_at=clock_timestamp()+make_interval(secs=>$2),
    lease_token=NULL,lease_expires_at=NULL WHERE application_id=$1`,[applicationId,delaySeconds]);
}

async function finishEvaluation(db,row,decision) {
  const missingData=decision.outcome==='DATA_REQUIRED';
  await db.query(`UPDATE fintrust.lending_application_states SET outcome=$2,reason_codes=$3,
    assessed_at=to_timestamp($4),processing_status='REPORT_PENDING',updated_at=clock_timestamp()
    WHERE application_id=$1`,[row.application_id,decision.outcome,
      missingData?['DATA_REQUIRED']:decision.reasons,decision.evaluatedAt]);
  await db.query(`UPDATE fintrust.lending_review_jobs SET kind='REPORT',last_error=NULL,
    lease_token=NULL,lease_expires_at=NULL WHERE application_id=$1`,[row.application_id]);
}

async function continueAfterFirstRound(pool,job,row,firstRound) {
  await transaction(pool,async db=>{
    if (!(await currentLease(db,job))) return;
    const lookup=await first(db,`SELECT * FROM fintrust.lending_lookup_requests WHERE application_id=$1 FOR UPDATE`,
      [row.application_id]);
    if (pendingLookup(lookup.status)) {
      await releaseLookupJob(db,row.application_id,2);
      return;
    }
    if (lookup.status==='COMPLETED') {
      const applied=await createLookupFinancialSnapshot(db,row,lookup);
      if (applied.status==='COMPLETED') {
        await releaseLookupJob(db,row.application_id);
        return;
      }
      await db.query(`UPDATE fintrust.lending_lookup_requests SET status=$2,reason=$3 WHERE id=$1`,
        [lookup.id,applied.status,applied.reason]);
      await audit(db,null,null,'LENDING_LOOKUP_'+applied.status,lookup.id);
      lookup.status=applied.status;
    }
    // Declining or being unable to supply data preserves the original score.
    // If current data became unsafe to re-use, send the report to Admin.
    const outcome=lookup.status==='FAILED'?'DATA_REQUIRED':firstRound.outcome;
    await finishEvaluation(db,row,{outcome,reasons:firstRound.reason_codes,evaluatedAt:+firstRound.created_at/1000});
  });
}

async function evaluateLookupRound(pool,job,row,adapter,lookup,firstRound) {
  const dti=hasDtiPolicy(row);
  const policyDeployment=dti?adapter?.dtiDeploymentRef:adapter?.deploymentRef;
  const lookupDeployment=dti?adapter?.dtiDeploymentRef:adapter?.lookupDeploymentRef;
  if (!adapter?.evaluateLookup || !lookupDeployment || policyDeployment!==row.deployment_ref) {
    throw Error('DEPLOYMENT_UNAVAILABLE');
  }
  const round=firstRound ? 2 : 1;
  async function roundTwoAuthorized(db) {
    if (round===1) return true;
    const grant=await first(db,`SELECT 1 FROM fintrust.lending_lookup_requests
      WHERE id=$1 AND consent_status='GRANTED' AND status='COMPLETED'
        AND expires_at>clock_timestamp() FOR UPDATE`,[lookup.id]);
    if (grant) return true;
    await db.query(`UPDATE fintrust.lending_lookup_requests
      SET status=CASE WHEN consent_status='REVOKED' THEN 'REVOKED' ELSE 'EXPIRED' END,
        reason='Quyền tra cứu kết thúc trước khi vòng 2 được chốt. Hồ sơ chuyển thẩm định thủ công.'
      WHERE id=$1 AND status='COMPLETED'`,[lookup.id]);
    await db.query(`UPDATE fintrust.lending_application_states s SET borrower_revision=r.borrower_revision,
      snapshot_issued_at=to_timestamp((e.request->'snapshot'->>'issued_at')::bigint),
      snapshot_expires_at=to_timestamp((e.request->'snapshot'->>'expires_at')::bigint)
      FROM fintrust.lending_lookup_rounds r JOIN fintrust.lending_evaluation_attempts e
        ON (e.application_id,e.attempt)=(r.application_id,r.round)
      WHERE s.application_id=$1 AND r.application_id=s.application_id AND r.round=1`,[row.application_id]);
    await audit(db,null,null,'LENDING_LOOKUP_ROUND_TWO_AUTHORIZATION_ENDED',lookup.id);
    await finishEvaluation(db,row,{outcome:'DATA_REQUIRED',evaluatedAt:Date.now()/1000});
    return false;
  }
  const {attempt,baseline}=await transaction(pool,async db=>{
    if (!(await currentLease(db,job))) return {};
    if (!(await roundTwoAuthorized(db))) return {};
    const baseline=firstRound && await first(db,`SELECT request FROM fintrust.lending_evaluation_attempts
      WHERE application_id=$1 AND attempt=1`,[row.application_id]);
    if (firstRound && !baseline) throw Error('LOOKUP_BASELINE_MISSING');
    await db.query(`UPDATE fintrust.lending_application_states SET processing_status='EVALUATING'
      WHERE application_id=$1`,[row.application_id]);
    const previous=await first(db,`SELECT * FROM fintrust.lending_evaluation_attempts
      WHERE application_id=$1 AND attempt=$2`,[row.application_id,round]);
    return {attempt:previous??await storeAttempt(db,row.application_id,lookupDeployment,
      requestFor(row,round),lookupFingerprint),baseline};
  });
  if (!attempt) return;
  const request=attempt.request;
  assert.equal(attempt.deployment_ref,lookupDeployment);
  assert.equal(attempt.fingerprint,lookupFingerprint(request));
  if (adapter.localOnly && Date.now()>=Number(request.snapshot.expires_at)*1000) {
    await transaction(pool,async db=>{
      if (!(await currentLease(db,job))) return;
      if (!(await roundTwoAuthorized(db))) return;
      if (lookup) await db.query(`UPDATE fintrust.lending_lookup_requests SET status='EXPIRED',
        reason='Bản chụp hết hiệu lực trước khi hợp đồng hoàn tất xét duyệt.',resolved_at=clock_timestamp()
        WHERE id=$1`,[lookup.id]);
      await audit(db,null,null,'LENDING_LOOKUP_EVALUATION_EXPIRED',lookup?.id ?? row.application_id);
      await finishEvaluation(db,row,{outcome:'DATA_REQUIRED',evaluatedAt:Date.now()/1000});
    });
    return;
  }
  const result=await adapter.evaluateLookup(request,row,baseline?.request??null);
  assert.equal(result.fingerprint,attempt.fingerprint);
  assert.equal(result.borrower_revision,request.snapshot.borrower_revision);
  assert.deepEqual(result.policy_ref,request.policy_ref);
  assert.ok([1,2,3].includes(result.outcome) && Array.isArray(result.reasons));
  assert.equal(result.outcome!==2,result.reasons.length===0);
  assert.ok(result.reasons.every((reason,index)=>reason>0 && reasonCodes[reason] && (!index||reason>result.reasons[index-1])));
  const outcome=['','CONTRACT_PASS','CONTRACT_FAIL','DATA_REQUIRED'][result.outcome];
  const reasons=result.reasons.map(reason=>reasonCodes[reason]);
  await transaction(pool,async db=>{
    if (!(await currentLease(db,job))) return;
    if (!(await roundTwoAuthorized(db))) return;
    await db.query(`UPDATE fintrust.lending_evaluation_attempts SET decision=$3 WHERE application_id=$1 AND attempt=$2`,
      [row.application_id,round,result]);
    const lookupId=lookup?.id ?? (outcome==='DATA_REQUIRED'
      ? await createAutomaticLookup(db,row.application_id,row.borrower_id,request,row.rules) : null);
    if (!lookupId) {
      await finishEvaluation(db,row,{outcome,reasons,evaluatedAt:result.evaluated_at});
      return;
    }
    await db.query(`INSERT INTO fintrust.lending_lookup_rounds
      (application_id,round,borrower_id,borrower_revision,policy_id,lookup_request_id,fts,outcome,reason_codes,decision_fingerprint,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,to_timestamp($11))`,
    [row.application_id,round,row.borrower_id,row.borrower_revision,row.policy_id,lookupId,row.fts_total,outcome,reasons,
      result.fingerprint,result.evaluated_at]);
    if (round===1) await releaseLookupJob(db,row.application_id);
    else await finishEvaluation(db,row,{outcome,reasons,evaluatedAt:result.evaluated_at});
  });
}

export async function notifyLendingReport(db, id, audience) {
  await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,report_id,event_key)
    SELECT recipient.user_id,a.id,r.id,'REPORT_READY:' || pdf.id::text
    FROM fintrust.applications a JOIN fintrust.assessment_reports r ON r.application_id=a.id
    JOIN LATERAL (SELECT id FROM fintrust.report_pdf_versions WHERE application_id=a.id ORDER BY version_no DESC LIMIT 1) pdf ON true
    CROSS JOIN LATERAL (
      SELECT admin_id AS user_id FROM fintrust.admin_review_scopes WHERE application_id=a.id AND $2='ADMIN'
      UNION
      SELECT m.user_id FROM fintrust.members m
        WHERE m.organization_id=a.organization_id AND m.status='ACTIVE'
          AND m.role IN ('LENDER_OWNER','LENDER_MANAGER') AND $2='LENDER'
    ) recipient JOIN fintrust.users u ON u.id=recipient.user_id AND u.status='ACTIVE'
    WHERE a.id=$1 ON CONFLICT (user_id,event_key) DO NOTHING`,[id,audience]);
}

export async function issueLendingPdf(db,id,reportId,prior=null,narrativeOverride=null) {
  const pinned=await first(db,'SELECT * FROM fintrust.lending_report_inputs WHERE application_id=$1',[id]);
  const {generated_at:generatedAt}=await first(db,'SELECT clock_timestamp() AS generated_at');
  const decision = await first(db,`SELECT decision,reason,decided_at FROM fintrust.admin_decisions
    WHERE application_id=$1`,[id]);
  const options={decision,assessment:pinned.facts,narrative:narrativeOverride ?? pinned.narrative,applicationId:id,
    versionNumber:(prior?.version_no ?? 0)+1,generatedAt};
  const current = Boolean(pinned.facts.rulesVersion);
  const [admin,staff,lender] = current
    ? await Promise.all(['ADMIN','STAFF','LENDER'].map(audience=>assessmentPdf({...options,audience})))
    : [renderLendingReport({...options,audience:'ADMIN'}),renderLendingReport({...options,audience:'STAFF'}),null];
  return first(db,`INSERT INTO fintrust.report_pdf_versions
    (report_id,application_id,version_no,template_version,generated_at,pdf_bytes,lender_pdf_bytes,operator_pdf_bytes,narrative_override)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,version_no,generated_at,template_version,narrative_override`,
  [reportId,id,options.versionNumber,current ? assessmentTemplateVersion : lendingReportTemplateVersion,generatedAt,admin,staff,lender,narrativeOverride]);
}

export async function processLendingReview(pool,{adapter,historicalAdapter,aiEnabled=process.env.FINTRUST_OLLAMA_ENABLED==='1'}={}) {
  const job=await claim(pool);
  if (!job) return false;
  try {
    const row=await first(pool,`SELECT s.*,f.*,p.*,a.id AS application_id,a.amount_vnd,a.term_months,
      owner.fixture_key AS borrower_fixture_key,bank_data.synthetic_inputs->>'source' AS bank_source,
      ps.deployment_ref,v.name AS package_name,o.name AS lender_name,v.min_vnd,v.max_vnd,v.min_months,v.max_months
      FROM fintrust.lending_application_states s
      JOIN fintrust.applications a ON a.id=s.application_id
      JOIN fintrust.package_versions v ON v.id=s.package_version_id
      JOIN fintrust.organizations o ON o.id=a.organization_id
      JOIN fintrust.lending_policies p ON p.id=s.policy_id
      JOIN fintrust.lending_policy_sync ps ON ps.policy_id=p.id
      JOIN fintrust.lending_financial_states f ON (f.borrower_id,f.revision)=(s.borrower_id,s.borrower_revision)
      JOIN fintrust.users owner ON owner.id=s.borrower_id
      JOIN fintrust.financial_snapshots bank_data ON bank_data.id=f.bank_snapshot_id
      WHERE s.application_id=$1`,[job.application_id]);
    // Historical policies keep their exact deployment. An unavailable
    // Testnet receipt cannot be replaced by local execution.
    const historicRef=hasDtiPolicy(row)?historicalAdapter?.dtiDeploymentRef:historicalAdapter?.deploymentRef;
    if (historicRef && row.deployment_ref===historicRef) adapter=historicalAdapter;
    if (job.kind==='EVALUATE') {
      assert.equal(row.outcome,null);
      const lookup=await first(pool,`SELECT id FROM fintrust.lending_lookup_requests WHERE application_id=$1`,[row.application_id]);
      if (lookup || adapter?.evaluateLookup) {
        const firstRound=lookup && await first(pool,`SELECT * FROM fintrust.lending_lookup_rounds WHERE application_id=$1 AND round=1`,
          [row.application_id]);
        if (firstRound && firstRound.borrower_revision===row.borrower_revision) {
          await continueAfterFirstRound(pool,job,row,firstRound);
        } else {
          await evaluateLookupRound(pool,job,row,adapter,lookup,firstRound);
        }
        return true;
      }
      const decision=await evaluate(pool,job,row,adapter);
      if (!decision) return true;
      await transaction(pool,async db=>{
        if (!(await currentLease(db,job))) return;
        await db.query(`UPDATE fintrust.lending_evaluation_attempts SET decision=$3 WHERE application_id=$1 AND attempt=$2`,
          [row.application_id,decision.attempt,decision.result]);
        await db.query(`UPDATE fintrust.lending_application_states SET outcome=$2,reason_codes=$3,
          assessed_at=to_timestamp($4),processing_status='REPORT_PENDING',updated_at=clock_timestamp()
          WHERE application_id=$1`,[row.application_id,decision.outcome,decision.reasons,decision.result.evaluated_at]);
        await db.query(`UPDATE fintrust.lending_review_jobs SET kind='REPORT',last_error=NULL,
          lease_token=NULL,lease_expires_at=NULL WHERE application_id=$1`,[row.application_id]);
      });
      return true;
    }

    const evaluation=await first(pool,`SELECT request,decision,deployment_ref FROM fintrust.lending_evaluation_attempts
      WHERE application_id=$1 AND request->'snapshot'->>'borrower_revision'=$2
        AND decision IS NOT NULL ORDER BY attempt DESC LIMIT 1`,[row.application_id,row.borrower_revision]);
    const dtiEvidence=hasDtiPolicy(row)?evaluation:null;
    const dti=projectedDti(dtiEvidence?.request,row.rules.maxProjectedDtiBps);
    if (dti) {
      if (!dtiEvidence) dti.status='UNKNOWN';
      else if (row.reason_codes.includes('DATA_REQUIRED')) {
        dti.status=dti.comparison==='DATA_REQUIRED' ? 'DATA_REQUIRED' : 'UNKNOWN';
      } else dti.status=row.reason_codes.includes('PROJECTED_DTI') ? 'FAIL' : 'PASS';
    }
    const execution=evaluation?.decision?.evidence ?? (evaluation ? {network:evaluation.deployment_ref.startsWith('soroban-local:')?'local':'mock'} : null);
    const facts={execution,source:'FINTRUST_SYNTHETIC_VN',modelVersion:row.model_version,amountVnd:Number(row.amount_vnd),
      termMonths:row.term_months,score:row.fts_total,minFts:row.min_fts,outcome:row.outcome,reasonCodes:row.reason_codes,
      components:financialComponents(row),metrics:row.fts_metrics,
      thresholds:{cashFlow:row.rules.minCashFlow,repaymentCapacity:row.rules.minRepaymentCapacity,
        savings:row.rules.minSavings,reserve:row.rules.minReserve,incomeStability:row.rules.minIncomeStability},
      packageName:row.package_name,lenderName:row.lender_name,packageVersion:row.version_number,
      rulesVersion:dti?'lending-rules-v2':'lending-rules-v1',...(dti ? {projectedDti:dti} : {}),assessedAt:row.assessed_at.toISOString()};
    const text=assessmentNarrative(facts);
    await transaction(pool,async db=>{
      if (!(await currentLease(db,job))) return;
      const id=row.application_id;
      const entry=await first(db,`INSERT INTO fintrust.assessment_reports(application_id,version,reviewer_summary,staff_summary,components)
        VALUES($1,$2,$3,$4,$5) RETURNING id`,[id,assessmentTemplateVersion,text.summary,
        'FinTrust đã chuyển báo cáo mô phỏng cho ngân hàng.',facts.components]);
      await db.query('INSERT INTO fintrust.lending_report_inputs(application_id,facts,narrative) VALUES($1,$2,$3)',[id,facts,text]);
      await issueLendingPdf(db,id,entry.id);
      if (aiEnabled) await db.query(`INSERT INTO fintrust.lending_assessment_ai_jobs(application_id) VALUES($1)
        ON CONFLICT (application_id) DO NOTHING`,[id]);
      const pass=row.outcome==='CONTRACT_PASS';
      await db.query(`UPDATE fintrust.lending_application_states SET status=$2,processing_status='COMPLETE',
        handed_off_at=CASE WHEN $3 THEN clock_timestamp() END,updated_at=clock_timestamp() WHERE application_id=$1`,
      [id,pass?'PENDING_BANK_CONFIRMATION':'WAITING_FINTRUST_ADMIN',pass]);
      await audit(db,row.borrower_id,row.organization_id,pass?'LENDING_CONTRACT_APPROVED':'LENDING_EXCEPTION_READY',id);
      if (pass && row.disbursement_mode==='AUTO') {
        await audit(db,null,row.organization_id,'FINTRUST_APPROVED',id);
        await notifyLendingEvent(db,id,'FINTRUST_APPROVED',['BORROWER','LENDER','ADMIN']);
        await authorizeLendingBank(db,{applicationId:id,decision:'AGREE',source:'BANK_DELEGATION',
          reason:'Hợp đồng đạt điều kiện; ngân hàng ủy quyền giải ngân tự động.'});
      }
      await notifyLendingReport(db,id,pass?'LENDER':'ADMIN');
      await db.query(`UPDATE fintrust.lending_review_jobs SET completed_at=clock_timestamp(),
        lease_token=NULL,lease_expires_at=NULL,last_error=NULL WHERE application_id=$1`,[id]);
    });
  } catch (error) {
    const dataRequired=error.message==='DATA_REQUIRED';
    if (process.env.FINTRUST_DEBUG_ERRORS === '1') {
      console.error(JSON.stringify({ event:'lending_review_job_failed', kind:job.kind,
        code:error?.code ?? null, error:error?.message ?? 'Unknown error' }));
    }
    await transaction(pool,async db=>{
      if (!(await currentLease(db,job))) return;
      const status = job.kind==='REPORT'?'REPORT_PENDING':dataRequired?'DATA_REQUIRED':'RPC_RETRY';
      await db.query(`UPDATE fintrust.lending_application_states SET processing_status=$2,
        updated_at=clock_timestamp() WHERE application_id=$1`,[job.application_id,status]);
      await db.query(`UPDATE fintrust.lending_review_jobs SET last_error=$2,lease_token=NULL,
        lease_expires_at=NULL,available_at=clock_timestamp()+make_interval(secs=>least(300,attempts*5))
        WHERE application_id=$1`,[job.application_id,status]);
    });
  }
  return true;
}
