import { missing, transaction, uuid } from './phase04-db.mjs';
import { lenderActor } from './application-access-v02.mjs';

const selectInbox = `SELECT n.*,rem.loan_id,rem.installment_id,rem.code,rem.business_day::text AS business_day FROM fintrust.notifications n
  JOIN fintrust.applications a ON a.id=n.application_id
  LEFT JOIN fintrust.assignments x ON x.application_id=a.id
  LEFT JOIN fintrust.lending_reminders rem ON rem.application_id=a.id AND rem.user_id=n.user_id
    AND n.event_key='LENDING_REMINDER:' || rem.installment_id || ':' || rem.code || ':' || rem.business_day`;
const analysisEvent = 'APPLICATION_ANALYZING';

export async function notifyLendingIntake(db, applicationId, organizationId) {
  await db.query(`INSERT INTO fintrust.notifications(user_id,application_id,event_key)
    SELECT m.user_id,$1,$3 FROM fintrust.members m JOIN fintrust.users u ON u.id=m.user_id
    WHERE m.organization_id=$2 AND m.status='ACTIVE' AND u.status='ACTIVE'
      AND m.role IN ('LENDER_OWNER','LENDER_MANAGER')
    ON CONFLICT (user_id,event_key) DO NOTHING`,
  [applicationId,organizationId,`${analysisEvent}:${applicationId}`]);
}

function dto(row) {
  const events = {
    FREE_T3:'INSTALLMENT_REMINDER_3D',FREE_T1:'INSTALLMENT_REMINDER_1D',LATE:'INSTALLMENT_OVERDUE',
    AUTOPAY_T10:'AUTOPAY_REMINDER_10D',AUTOPAY_T5:'AUTOPAY_REMINDER_5D',
    AUTOPAY_T3:'AUTOPAY_REMINDER_3D',AUTOPAY_T1:'AUTOPAY_REMINDER_1D',
    AUTOPAY_DUE:'AUTOPAY_DUE',AUTOPAY_INSUFFICIENT:'AUTOPAY_INSUFFICIENT_BALANCE'
  };
  const event = events[row.code] ?? row.event_key.split(':',1)[0];
  return {
    id:row.id, applicationId:row.application_id, event, reportId:row.report_id,
    ...(event === analysisEvent ? {status:'ANALYZING'} : {}),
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
        return rows.map(dto);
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
        return dto(rows[0]);
      });
    }
  };
}
