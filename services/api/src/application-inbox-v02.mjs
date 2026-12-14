import { missing, transaction, uuid } from './phase04-db.mjs';
import { lenderActor } from './application-access-v02.mjs';

const selectInbox = `SELECT n.*,rem.loan_id,rem.installment_id,rem.code,rem.business_day::text AS business_day,loan.id AS disbursed_loan_id,p.disbursement_mode,ad.application_id AS manually_reviewed FROM fintrust.notifications n
  JOIN fintrust.applications a ON a.id=n.application_id
  LEFT JOIN fintrust.lending_application_states ls ON ls.application_id=a.id
  LEFT JOIN fintrust.lending_policies p ON p.id=ls.policy_id
  LEFT JOIN fintrust.admin_decisions ad ON ad.application_id=a.id
  LEFT JOIN fintrust.lending_loans loan ON loan.application_id=a.id AND n.user_id=a.borrower_id
    AND n.event_key='LOAN_DISBURSED:' || a.id
  LEFT JOIN fintrust.assignments x ON x.application_id=a.id
  LEFT JOIN fintrust.lending_reminders rem ON rem.application_id=a.id AND rem.user_id=n.user_id
    AND n.event_key='LENDING_REMINDER:' || rem.installment_id || ':' || rem.code || ':' || rem.business_day`;
const analysisEvent = 'APPLICATION_ANALYZING';

export async function notifyLendingEvent(db, applicationId, event, audiences) {
  await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key,created_at)
    SELECT u.id,$1,$2,clock_timestamp() FROM fintrust.applications a
    CROSS JOIN LATERAL (
      SELECT a.borrower_id AS user_id WHERE 'BORROWER'=ANY($3::text[])
      UNION
      SELECT m.user_id FROM fintrust.members m JOIN fintrust.organizations o ON o.id=m.organization_id
        WHERE m.organization_id=a.organization_id AND m.status='ACTIVE' AND o.status='ACTIVE'
          AND m.role IN ('LENDER_OWNER','LENDER_MANAGER') AND 'LENDER'=ANY($3::text[])
      UNION
      SELECT scope.admin_id FROM fintrust.admin_review_scopes scope
        WHERE scope.application_id=a.id AND 'ADMIN'=ANY($3::text[])
    ) recipient JOIN fintrust.users u ON u.id=recipient.user_id AND u.status='ACTIVE'
    WHERE a.id=$1 ON CONFLICT (user_id,event_key) DO NOTHING`,
  [applicationId,`${event}:${applicationId}`,audiences]);
}

const autoEvents = {
  APPLICATION_ANALYZING:['ANALYZING','Đã nhận hồ sơ · FinTrust đang phân tích','Có hồ sơ mới · FinTrust đang phân tích'],
  FINTRUST_APPROVED:['FINTRUST_APPROVED','FinTrust đã tự động duyệt','Hồ sơ đã được FinTrust duyệt'],
  LOAN_TERMS_READY:['AWAITING_TERMS_ACCEPTANCE','Điều khoản đã sẵn sàng · Xem và chấp thuận'],
  TERMS_ACCEPTED:['ACCEPTED','Đã chấp thuận điều khoản'],
  PAYOUT_PENDING:['PAYOUT_PENDING','Đang giải ngân'],
  PAYOUT_UNKNOWN:['PAYOUT_UNKNOWN','Đang đối soát'],
  PAYOUT_FAILED:['PAYOUT_FAILED','Giải ngân chưa thành công'],
  LOAN_DISBURSED:['DISBURSED','Khoản vay đã giải ngân','Đã giải ngân tự động']
};

function dto(row, role) {
  const events = {
    FREE_T3:'INSTALLMENT_REMINDER_3D',FREE_T1:'INSTALLMENT_REMINDER_1D',LATE:'INSTALLMENT_OVERDUE',
    AUTOPAY_T10:'AUTOPAY_REMINDER_10D',AUTOPAY_T5:'AUTOPAY_REMINDER_5D',
    AUTOPAY_T3:'AUTOPAY_REMINDER_3D',AUTOPAY_T1:'AUTOPAY_REMINDER_1D',
    AUTOPAY_DUE:'AUTOPAY_DUE',AUTOPAY_INSUFFICIENT:'AUTOPAY_INSUFFICIENT_BALANCE'
  };
  const event = events[row.code] ?? row.event_key.split(':',1)[0];
  const lookup = event==='LOOKUP_CONSENT_REQUIRED' ? ['LOOKUP_CONSENT_REQUIRED','Vui lòng cấp quyền tra cứu dữ liệu ngân hàng'] : null;
  const auto = lookup || row.disbursement_mode==='AUTO' && (event!=='FINTRUST_APPROVED' || !row.manually_reviewed) && autoEvents[event];
  const message = auto && (role==='BORROWER' ? auto[1] : auto[2] ?? auto[1]);
  return {
    id:row.id, applicationId:row.application_id, event, reportId:row.report_id,
    ...(event === analysisEvent ? {status:'ANALYZING'} : {}),
    ...(auto ? {status:auto[0],message} : {}),
    ...(row.disbursed_loan_id ? {loanId:row.disbursed_loan_id} : {}),
    ...(row.code ? {loanId:row.loan_id,installmentId:row.installment_id,
      reminderCode:row.code,businessDay:row.business_day} : {}),
    createdAt:row.created_at.toISOString(), readAt:row.read_at?.toISOString() ?? null
  };
}

async function visible(db,session) {
  const base = ' WHERE n.user_id=$1 AND a.submitted_at IS NOT NULL';
  if (session.role === 'BORROWER') return [base+' AND a.borrower_id=$1',[session.userId]];
  if (session.role === 'PLATFORM_ADMIN') return [base+` AND EXISTS (
     SELECT 1 FROM fintrust.admin_review_scopes WHERE application_id=a.id AND admin_id=$1
  )`,[session.userId]];
  const org = await lenderActor(db,session);
  return [base+` AND a.organization_id=$2 AND ($3::uuid IS NULL OR
    (x.member_id=$3 AND split_part(n.event_key, ':', 1) <> '${analysisEvent}'))`,
  [session.userId,org.id,org.staff ? org.memberId : null]];
}

export function createApplicationInbox(pool) {
  return {
    list(session) {
      return transaction(pool,async db=>{
        const [where,values] = await visible(db,session);
        const {rows} = await db.query(selectInbox+where+' ORDER BY n.created_at DESC,n.id',values);
        return rows.map(row=>dto(row,session.role));
      });
    },
    read(session,id) {
      if (!uuid(id)) missing();
      return transaction(pool,async db=>{
        const [where,values] = await visible(db,session);
        const eligible = selectInbox.replace(/^SELECT .* FROM /,'SELECT n.id FROM ')+where+` AND n.id=$${values.length+1}`;
        const result = await db.query(`UPDATE fintrust.notifications
          SET read_at=coalesce(read_at,clock_timestamp()) WHERE id=(${eligible}) RETURNING *`,[...values,id]);
        if (!result.rowCount) missing();
        const {rows} = await db.query(selectInbox+where+` AND n.id=$${values.length+1}`,[...values,id]);
        return dto(rows[0],session.role);
      });
    }
  };
}
