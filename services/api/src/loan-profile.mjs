import { AuthApiError } from './auth-v02.mjs';
import { readFileSync } from 'node:fs';
import { reviewAccess } from './application-access-v02.mjs';
import { digest, first, invalid, missing, transaction, uuid } from './phase04-db.mjs';
import { fillPdf } from './form-pdf.mjs';

const {template,fields: mapping} = JSON.parse(readFileSync(
  new URL('../templates/FinTrust_Loan_Form_Fields.json',import.meta.url),'utf8'));
const allowed = new Map(mapping.map(field=>[field.name,field]));
const locked = /^(form_(number|date)_p[123]|lender_name|loan_(package|amount_vnd|term_months|interest_rate)|repayment_(bank|account_holder|account_number|method)|confirmation_(date|ref)|borrower_signature_name)$/;
const monetary = /^(monthly_|life_insurance_value$|debt_[123]_(limit|balance)_vnd$)/;
const plainObject = value => value && typeof value==='object' && !Array.isArray(value);

function isDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return false;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(iso+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===iso;
}

export function validateLoanProfile(input) {
  if (input===undefined) return null;
  if (!plainObject(input) || Object.keys(input).length!==1 || !plainObject(input.fields)) invalid('Hồ sơ bổ sung không hợp lệ.');
  const result = {};
  for (const [name,value] of Object.entries(input.fields).sort(([a],[b])=>a.localeCompare(b))) {
    // Older iOS builds submitted this PDF-only field. Derive it at save time.
    if (name === 'borrower_signature_name') continue;
    const definition = allowed.get(name);
    if (!definition || locked.test(name)) invalid('Hồ sơ bổ sung chứa trường không được phép.');
    if (definition.type==='checkbox') {
      if (typeof value!=='boolean') invalid('Trường lựa chọn phải là boolean.');
      result[name]=value;
      continue;
    }
    if (typeof value!=='string' || value.length>(definition.multiline ? 480 : 180)
      || /[\p{Cc}\p{Cf}]/u.test(value.replace(definition.multiline ? /\n/g : /$^/g,''))) invalid('Nội dung trường không hợp lệ.');
    const clean = value.trim().normalize('NFC');
    if (!clean) continue;
    if (/(dob|issue_date|contract_expiry)$/.test(name) && !isDate(clean)) invalid('Ngày phải theo dd/mm/yyyy.');
    if (/(_phone)$/.test(name) && !/^\+?[0-9 .()-]{7,20}$/.test(clean)) invalid('Số điện thoại không hợp lệ.');
    if (/_email$/.test(name) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) invalid('Email không hợp lệ.');
    if (/^(borrower|spouse)_id$/.test(name) && !/^[A-Za-z0-9]{6,20}$/.test(clean)) invalid('Số giấy tờ không hợp lệ.');
    if (monetary.test(name)) {
      const pattern=name==='monthly_net_income' ? /^-?(?:0|[1-9][0-9]{0,14})$/ : /^(?:0|[1-9][0-9]{0,14})$/;
      if (!pattern.test(clean)) invalid('Số tiền phải là VND nguyên, không có dấu phân cách.');
    }
    if (name==='dependents_count' && !/^([0-9]|[1-9][0-9])$/.test(clean)) invalid('Số người phụ thuộc không hợp lệ.');
    result[name]=clean;
  }
  const keys = Object.keys(result);
  for (const group of ['education_','housing_','marital_','contract_','overdue_','repayment_']) {
    if (keys.filter(key=>key.startsWith(group) && result[key]===true).length>1) invalid('Chỉ chọn một phương án trong mỗi nhóm.');
  }
  if (result.borrower_confirmed!==true) invalid('Cần xác nhận hồ sơ đề nghị vay.');
  if (keys.some(key=>key.startsWith('spouse_')) && !result.marital_married) invalid('Thông tin vợ/chồng chỉ áp dụng khi đã kết hôn.');
  if (result.life_insurance_provider && !(Number(result.life_insurance_value)>0)) invalid('Cần giá trị bảo hiểm khi khai nhà cung cấp.');
  if (result.contract_expiry && (result.contract_indefinite ||
    !['contract_1_year','contract_3_years','contract_other'].some(key=>result[key]))) invalid('Ngày hết hạn cần loại hợp đồng phù hợp.');
  for (let i=1;i<=3;i++) {
    const prefix = `debt_${i}_`;
    if (keys.some(key=>key.startsWith(prefix)) && (!result[prefix+'lender'] || !result[prefix+'balance_vnd'])) {
      invalid('Mỗi khoản nợ cần tổ chức cho vay và số dư.');
    }
  }
  return result;
}

export async function saveLoanProfile(db,id,fields,offer) {
  const row = await first(db,`SELECT a.id,a.submitted_at,a.amount_vnd,a.term_months,
      b.account_mask,o.name FROM fintrust.applications a
    JOIN fintrust.bank_accounts b ON b.id=a.payout_account_id
    JOIN fintrust.organizations o ON o.id=a.organization_id WHERE a.id=$1`,[id]);
  const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh'}).format(row.submitted_at);
  const values = {...fields,lender_name:row.name,loan_package:`${offer.name} · V${offer.version_no}`,
    loan_amount_vnd:String(row.amount_vnd),loan_term_months:String(row.term_months),
    loan_interest_rate:String(offer.annual_interest_pct),repayment_account_number:row.account_mask,
    repayment_method:offer.repayment_method,confirmation_date:date,confirmation_ref:id,
    ...(fields.borrower_name ? {borrower_signature_name:fields.borrower_name} : {})};
  for (let page=1;page<=3;page++) {
    values[`form_number_p${page}`]=id;
    values[`form_date_p${page}`]=date;
  }
  await db.query('INSERT INTO fintrust.loan_application_profiles(application_id,fields,confirmed_at) VALUES($1,$2,$3)',[id,values,row.submitted_at]);
}

export async function loanProfilePdf(pool,session,scope,id) {
  if (!uuid(id)) missing();
  const snapshot = await transaction(pool,async db=>{
    if (scope==='borrower') {
      if (session.role!=='BORROWER' || !(await first(db,
        'SELECT 1 FROM fintrust.applications WHERE id=$1 AND borrower_id=$2 AND submitted_at IS NOT NULL',
        [id,session.userId]))) missing();
    } else {
      try {
        await reviewAccess(db,session,scope,id,{lock:scope==='lender'});
      } catch (error) {
        if (error instanceof AuthApiError && error.status===403) missing();
        throw error;
      }
      if (scope==='lender' && !(await first(db,`SELECT 1 FROM fintrust.applications a
        LEFT JOIN fintrust.lending_application_states s ON s.application_id=a.id
        LEFT JOIN fintrust.admin_decisions d ON d.application_id=a.id
        WHERE a.id=$1 AND (s.handed_off_at IS NOT NULL OR (s.application_id IS NULL AND d.decision='APPROVE'))`,[id]))) missing();
    }
    return first(db,'SELECT fields FROM fintrust.loan_application_profiles WHERE application_id=$1',[id]);
  });
  if (!snapshot) missing();
  const pdf_bytes = await fillPdf(template,snapshot.fields);
  return {pdf_bytes,pdf_checksum:digest(pdf_bytes),version_no:1};
}
