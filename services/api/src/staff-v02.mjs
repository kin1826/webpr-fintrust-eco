import { createHmac, randomUUID } from 'node:crypto';
import { activeOrganization, audit, digest, fail, first, idempotent, invalid, missing,
  operatorRoles, ownerRoles, requireKey, staffRoles, state, tenant, transaction, uuid } from './phase04-db.mjs';

const memberSelect = `SELECT m.*,u.display_name,u.email FROM fintrust.members m
  JOIN fintrust.users u ON u.id=m.user_id`;
const member = row => ({
  id:row.id, organizationId:row.organization_id, userId:row.user_id, displayName:row.display_name,
  email:row.email, role:row.role, status:row.status
});
const invitation = row => ({ id:row.id,email:row.email,role:row.role,status:row.status,expiresAt:new Date(row.expires_at).toISOString() });
const gmail = value => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) invalid('Địa chỉ Gmail không hợp lệ.');
  return email;
};
const unauthorized = () => fail(401,'UNAUTHENTICATED','Email hoặc mật khẩu FinTrust không đúng.');
const authUnavailable = () => fail(503,'TEMPORARILY_UNAVAILABLE','Dịch vụ Auth demo chưa sẵn sàng.');
function authFailure(error) {
  if (error.status === 429) fail(429,'RATE_LIMITED','Thử lại sau ít phút.');
  authUnavailable();
}
function isExpired(row) {
  return row.status === 'EXPIRED' || (row.status === 'PENDING' && new Date(row.expires_at).getTime() <= Date.now());
}
function checkInvitation(row,email) {
  if (!row) missing();
  if (row.email.toLowerCase() !== email) fail(403,'FORBIDDEN','Email không khớp lời mời.');
  if (!['PENDING','ACCEPTED'].includes(row.status) || isExpired(row)) state('Lời mời đã hết hạn hoặc không còn hiệu lực.');
}

async function credentialsFor(auth,email,password,displayName,canCreate) {
  let result;
  try {
    result = await auth.signIn(email,password);
  } catch (error) {
    if (![400,401].includes(error.status)) authFailure(error);
    if (!canCreate || (error.providerCode && error.providerCode !== 'invalid_credentials')) unauthorized();
    try {
      const settings = await auth.settings();
      if (settings.disable_signup !== false || settings.mailer_autoconfirm !== true || settings.external?.email !== true) authUnavailable();
      result = await auth.signUp(email,password,displayName);
    } catch (signupError) {
      if ([400,401,409,422].includes(signupError.status)) unauthorized();
      authFailure(signupError);
    }
    if (result?.user?.identities?.length === 0) unauthorized();
  }
  if (!result?.access_token || !uuid(result.user?.id)) authUnavailable();
  if (result.user.email?.toLowerCase() !== email) {
    await auth.signOut(result.access_token).catch(()=>{});
    unauthorized();
  }
  return result;
}

export function createStaffService(pool,auth,secret) {
  function tokenFor(id) {
    if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
      fail(503,'TEMPORARILY_UNAVAILABLE','Chưa cấu hình khóa phát lời mời demo.');
    }
    return createHmac('sha256',secret).update('fintrust:invite:v2:'+id).digest('base64url');
  }

  return {
    list(session) {
      return transaction(pool,async db=>{
        const org = await tenant(db,session,operatorRoles);
        const {rows} = await db.query(`${memberSelect} WHERE m.organization_id=$1 ORDER BY u.display_name,m.id`,[org.id]);
        return rows.map(member);
      });
    },

    invitations(session) {
      return transaction(pool,async db=>{
        const org = await tenant(db,session,ownerRoles);
        const {rows} = await db.query(`SELECT id,email,role,expires_at,
          CASE WHEN status='PENDING' AND expires_at<=statement_timestamp() THEN 'EXPIRED' ELSE status END AS status
          FROM fintrust.invitations WHERE organization_id=$1 ORDER BY expires_at DESC,id`,[org.id]);
        return rows.map(invitation);
      });
    },

    invite(session,input,key) {
      if (Object.keys(input).length !== 2 || !staffRoles.includes(input.role)) invalid('Chỉ mời Manager hoặc Staff.');
      const email = gmail(input.email);
      return transaction(pool,async db=>{
        const org = await tenant(db,session,ownerRoles,true);
        const result = await idempotent(db,{actor:session.userId,scope:org.id,operation:'staff.invite',key,input:[email,input.role]},async()=>{
          await db.query(`UPDATE fintrust.invitations SET status='EXPIRED'
            WHERE organization_id=$1 AND lower(email)=$2 AND status='PENDING' AND expires_at<=statement_timestamp()`,[org.id,email]);
          const occupied = await first(db,`SELECT 1 FROM fintrust.members m JOIN fintrust.users u ON u.id=m.user_id
            WHERE m.organization_id=$1 AND lower(u.email)=$2 AND m.status IN ('ACTIVE','SUSPENDED')`,[org.id,email]);
          if (occupied) fail(409,'CONFLICT','Địa chỉ đã là thành viên của tổ chức.');
          const id = randomUUID();
          const row = await first(db,`INSERT INTO fintrust.invitations(id,organization_id,invited_by,email,token_hash,role,expires_at)
            VALUES($1,$2,$3,$4,$5,$6,statement_timestamp()+interval '7 days') RETURNING *`,[id,org.id,org.memberId,email,digest(tokenFor(id)),input.role]);
          await audit(db,session.userId,org.id,'MEMBER_INVITED',id);
          return invitation(row);
        });
        return {...result,invitationToken:tokenFor(result.id)};
      });
    },

    async accept(input,key) {
      requireKey(key);
      const {invitationToken, credentials} = input;
      const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
      if (Object.keys(input).length !== 3 || typeof invitationToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationToken)
        || !credentials || typeof credentials !== 'object' || Object.keys(credentials).length !== 2
        || typeof credentials.password !== 'string' || credentials.password.length < 12 || credentials.password.length > 128
        || displayName.length < 2 || displayName.length > 100) invalid('Thông tin nhận lời mời không hợp lệ.');
      const email = gmail(credentials.email);
      const hash = digest(invitationToken);
      const lookup = await first(pool,'SELECT * FROM fintrust.invitations WHERE token_hash=$1',[hash]);
      checkInvitation(lookup,email);
      const available = await first(pool,"SELECT 1 FROM fintrust.organizations WHERE id=$1 AND status='ACTIVE'",[lookup.organization_id]);
      if (!available) fail(403,'FORBIDDEN','Tổ chức phải đang hoạt động.');
      const profile = await first(pool,'SELECT 1 FROM fintrust.users WHERE lower(email)=$1',[email]);
      const authResult = await credentialsFor(auth,email,credentials.password,displayName,!profile && lookup.status==='PENDING');
      try {
        return await transaction(pool,async db=>{
          const org = await activeOrganization(db,lookup.organization_id,true);
          const row = await first(db,'SELECT * FROM fintrust.invitations WHERE id=$1 AND organization_id=$2 AND token_hash=$3 FOR UPDATE',[lookup.id,org.id,hash]);
          checkInvitation(row,email);
          await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[email]);
          let profile = await first(db,'SELECT * FROM fintrust.users WHERE lower(email)=$1 OR auth_subject=$2',[email,authResult.user.id]);
          if (profile && (profile.auth_subject !== authResult.user.id || profile.email.toLowerCase() !== email
            || profile.kind !== 'LENDER' || profile.status !== 'ACTIVE')) {
            fail(403,'FORBIDDEN','Danh tính FinTrust hiện tại không thể nhận lời mời.');
          }
          if (!profile) {
            if (row.status !== 'PENDING') state('Lời mời đã được sử dụng.');
            profile = await first(db,`INSERT INTO fintrust.users(auth_subject,email,display_name,kind)
              VALUES($1,$2,$3,'LENDER') RETURNING id`,[authResult.user.id,email,displayName]);
          }
          const actor = profile.id;
          return idempotent(db,{actor,scope:row.id,operation:'staff.accept',key,input:[email,displayName]},async()=>{
            if (row.status !== 'PENDING') state('Lời mời đã được sử dụng.');
            const existing = await first(db,`SELECT 1 FROM fintrust.members
              WHERE user_id=$1 AND (status IN ('ACTIVE','SUSPENDED') OR (organization_id=$2 AND role='LENDER_OWNER'))`,[actor,org.id]);
            if (existing) fail(409,'CONFLICT','Danh tính đã có thành viên đang hoạt động hoặc bị tạm khóa.');
            const created = await first(db,`INSERT INTO fintrust.members(organization_id,user_id,role,status)
              VALUES($1,$2,$3,'ACTIVE')
              ON CONFLICT(organization_id,user_id) DO UPDATE SET role=excluded.role,status='ACTIVE' RETURNING id`,[org.id,actor,row.role]);
            await db.query("UPDATE fintrust.invitations SET status='ACCEPTED' WHERE id=$1",[row.id]);
            await audit(db,actor,org.id,'INVITATION_ACCEPTED',row.id);
            return member(await first(db,`${memberSelect} WHERE m.id=$1`,[created.id]));
          });
        });
      } finally {
        await auth.signOut(authResult.access_token).catch(()=>{});
      }
    },

    update(session,id,input,key) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
      const revoke = input.status === 'REVOKED';
      if (Object.keys(input).length !== 1 || (!revoke && !staffRoles.includes(input.role))) invalid('Chỉ đổi Manager/Staff hoặc thu hồi.');
      return transaction(pool,async db=>{
        const org = await tenant(db,session,ownerRoles,true);
        return idempotent(db,{actor:session.userId,scope:org.id,operation:'staff.update',key,input:[id,input.role ?? input.status]},async()=>{
          const target = await first(db,`${memberSelect} WHERE m.id=$1 AND m.organization_id=$2`,[id,org.id]);
          if (!target) missing();
          if (!staffRoles.includes(target.role)) fail(403,'FORBIDDEN','Không thể sửa quyền Owner.');
          if (revoke && target.status === 'REVOKED') return member(target);
          if (!revoke && target.status !== 'ACTIVE') state('Thành viên không ở trạng thái hoạt động.');
          if (!revoke && input.role === target.role) return member(target);
          const row = await first(db,`UPDATE fintrust.members SET role=$2,status=$3 WHERE id=$1 RETURNING *`,
            [id,revoke ? target.role : input.role,revoke ? 'REVOKED' : 'ACTIVE']);
          if (revoke || target.role === 'LENDER_STAFF') {
            await db.query('DELETE FROM fintrust.assignments WHERE member_id=$1 AND organization_id=$2',[id,org.id]);
          }
          if (revoke) await db.query('UPDATE fintrust.auth_sessions SET revoked_at=clock_timestamp() WHERE user_id=$1 AND revoked_at IS NULL',[target.user_id]);
          await audit(db,session.userId,org.id,revoke ? 'MEMBER_REVOKED' : 'MEMBER_ROLE_CHANGED',id);
          return member({...row,display_name:target.display_name,email:target.email});
        });
      });
    }
  };
}
