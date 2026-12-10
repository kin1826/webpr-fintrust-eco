import { missing, transaction, uuid } from './phase04-db.mjs';
import { lenderActor } from './application-access-v02.mjs';

const selectInbox = `SELECT n.* FROM fintrust.notifications n
  JOIN fintrust.applications a ON a.id=n.application_id
  LEFT JOIN fintrust.assignments x ON x.application_id=a.id`;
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
  const event = row.event_key.split(':',1)[0];
  return {
    id:row.id, applicationId:row.application_id, event, reportId:row.report_id,
    ...(event === analysisEvent ? {status:'ANALYZING'} : {}),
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
        const eligible = selectInbox.replace('SELECT n.*','SELECT n.id')+where+` AND n.id=$${values.length+1}`;
        const result = await db.query(`UPDATE fintrust.notifications
          SET read_at=coalesce(read_at,clock_timestamp()) WHERE id=(${eligible}) RETURNING *`,[...values,id]);
        if (!result.rowCount) missing();
        return dto(result.rows[0]);
      });
    }
  };
}
