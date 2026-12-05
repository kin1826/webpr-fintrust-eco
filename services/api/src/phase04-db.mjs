import { createHash } from 'node:crypto';
import { AuthApiError } from './auth-v02.mjs';

export const ownerRoles = ['LENDER_OWNER'];
export const operatorRoles = ['LENDER_OWNER', 'LENDER_MANAGER'];
export const staffRoles = ['LENDER_MANAGER', 'LENDER_STAFF'];
export const digest = value => createHash('sha256').update(value).digest();
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export const first = async (db, sql, values = []) => (await db.query(sql, values)).rows[0];

export function fail(status, code, message) {
  throw new AuthApiError(status, code, message);
}
export const missing = () => fail(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên.');
export const invalid = message => fail(422, 'VALIDATION', message);
export const state = message => fail(409, 'INVALID_STATE', message);

export async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') fail(409, 'CONFLICT', 'Dữ liệu đã được tạo bởi thao tác khác.');
    throw error;
  } finally {
    client.release();
  }
}

// All tenant writes take the organization row before touching membership or
// catalog rows. This also serializes against organization suspension.
export async function activeOrganization(db, id, write) {
  const org = await first(db, `SELECT id,name,status FROM fintrust.organizations
    WHERE id=$1 ${write ? 'FOR UPDATE' : 'FOR SHARE'}`, [id]);
  if (!org || org.status !== 'ACTIVE') {
    fail(403, 'FORBIDDEN', 'Tổ chức phải đang hoạt động.');
  }
  return org;
}

export async function tenant(db, session, roles, write = false) {
  if (!session.organizationId) fail(403, 'FORBIDDEN', 'Tài khoản không có quyền trong tổ chức.');
  const organization = await activeOrganization(db, session.organizationId, write);
  const member = await first(db, `SELECT id,role FROM fintrust.members
    WHERE organization_id=$1 AND user_id=$2 AND status='ACTIVE'`, [organization.id, session.userId]);
  if (!member || !roles.includes(member.role)) fail(403, 'FORBIDDEN', 'Tài khoản không có quyền trong tổ chức.');
  return { ...organization, memberId: member.id, memberRole: member.role };
}

export function requireKey(key) {
  if (typeof key !== 'string' || !key.trim() || key.length > 120) invalid('Thiếu hoặc sai Idempotency-Key.');
}

export async function idempotent(db, {actor, scope, operation, key, input}, perform) {
  requireKey(key);
  const index = [actor, scope, operation, key];
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [JSON.stringify(index)]);
  const hash = digest(JSON.stringify(input));
  const row = await first(db, `SELECT request_hash,response FROM fintrust.idempotency_requests
    WHERE actor_id=$1 AND scope_key=$2 AND operation=$3 AND request_key=$4`, index);
  if (row) {
    if (!hash.equals(row.request_hash)) fail(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã dùng cho nội dung khác.');
    return row.response;
  }
  const response = await perform();
  await db.query(`INSERT INTO fintrust.idempotency_requests(actor_id,scope_key,operation,request_key,request_hash,response)
    VALUES($1,$2,$3,$4,$5,$6)`, [...index, hash, response]);
  return response;
}

export async function audit(db, actor, organization, action, target) {
  await db.query(`INSERT INTO fintrust.audit_events(actor_user_id,organization_id,action,target_id)
    VALUES($1,$2,$3,$4)`, [actor, organization, action, target]);
}
