import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { assessmentNarrative, assessmentPdf } from '../src/assessment-template.mjs';
import { explainLocally, localEndpoint } from '../src/ollama.mjs';
import { validateLoanProfile } from '../src/loan-profile.mjs';

const facts = {
  outcome:'CONTRACT_FAIL',score:70,minFts:70,
  components:{cashFlow:59,repaymentCapacity:96},thresholds:{cashFlow:60,repaymentCapacity:60},
  reasonCodes:['CASH_FLOW'],amountVnd:10000000,termMonths:12,packageVersion:1,
  rulesVersion:'lending-rules-v1',assessedAt:'2026-12-11T00:00:00.000Z'
};
const options = {
  applicationId:'00000000-0000-4000-8000-000000000001', versionNumber:2,
  generatedAt:new Date(facts.assessedAt),audience:'LENDER'
};

test('report prints the assessed total and component threshold independently',async ()=>{
  const decision={decision:'APPROVE',reason:'Duyệt ngoại lệ',decided_at:options.generatedAt};
  const bytes=await assessmentPdf({...options,assessment:facts,narrative:assessmentNarrative(facts),decision});
  const form=(await PDFDocument.load(bytes)).getForm();
  const field = name=>form.getTextField(name).getText();
  assert.equal(field('fts_total'),'70');
  assert.equal(field('fts_floor'),'70');
  assert.match(field('component_details'),/Dòng tiền: 59 \/ ngưỡng 60/);
  assert.equal(field('assessment_source'),'CONTRACT');
  assert.equal(field('reason_codes'),'CASH_FLOW');
  assert.equal(field('fintrust_decision'),'APPROVE · FINTRUST_EXCEPTION');
  assert.equal(field('decision_reason'),decision.reason);
});

test('loan profile rejects unsupported and inapplicable values',()=>{
  const validate = fields=>validateLoanProfile({fields:{borrower_confirmed:true,...fields}});
  for (const fields of [
    {marital_single:true,spouse_name:'Tên giả'},
    {housing_owned:true,housing_rented:true},
    {monthly_income:'20.000.000'},
    {borrower_dob:'31/02/2000'},
    {form_number_p1:'spoof'},
    {debt_1_lender:'Mẫu'},
    {repayment_autopay:'true'},
    {borrower_name:'a'.repeat(181)}
  ]) assert.throws(()=>validate(fields),{code:'VALIDATION'});
  assert.equal(validate({borrower_signature_name:'Giá trị từ iOS cũ'}).borrower_signature_name,undefined);
  assert.equal(validate({borrower_name:'  Nguyễn Minh Ánh '}).borrower_name,'Nguyễn Minh Ánh');
});

test('Ollama uses only fixed loopback, requires JSON and falls back on timeout',async ()=>{
  const enabled={FINTRUST_OLLAMA_ENABLED:'1'};
  const unexpected=()=>assert.fail('disabled AI was called');
  assert.equal(await explainLocally(facts,{},unexpected),null);
  assert.equal(await explainLocally(facts,enabled,async (endpoint,options)=>{
    assert.equal(endpoint,localEndpoint);
    assert.equal(options.redirect,'error');
    const body=JSON.parse(options.body);
    assert.equal(body.model,'gemma2:9b');
    return Response.json({choices:[{message:{content:'{"explanation":"Dòng tiền thấp hơn ngưỡng."}'}}]});
  }),'Dòng tiền thấp hơn ngưỡng.');
  assert.equal(await explainLocally(facts,enabled,async ()=>{throw new DOMException('timeout','TimeoutError');}),null);
  assert.equal(await explainLocally(facts,enabled,async ()=>Response.json({choices:[{message:{content:'{"explanation":"ok","approve":true}'}}]})),null);
});
