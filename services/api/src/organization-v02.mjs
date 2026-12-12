import { createHash } from 'node:crypto';
import { AuthApiError } from './auth-v02.mjs';

const organizationDto = ({ id, name, status, submission_summary }) => ({
  id,
  name,
  status,
  ...(submission_summary ? { submissionSummary: submission_summary } : {}),
});

const transitions = new Map([
  ['APPROVE', ['PENDING_VERIFICATION', 'ACTIVE']],
  ['DECLINE', ['PENDING_VERIFICATION', 'REJECTED']],
  ['SUSPEND', ['ACTIVE', 'SUSPENDED']],
  ['REACTIVATE', ['SUSPENDED', 'ACTIVE']],
]);

function requireRole(session, roles) {
  if (!roles.includes(session.role)) {
    throw new AuthApiError(403, 'FORBIDDEN', 'Tài khoản không có quyền thực hiện thao tác này.');
  }
}

function reviewNote(value, label) {
  const note = typeof value === 'string' ? value.trim() : '';
  if (!note || note.length > 1000) {
    throw new AuthApiError(422, 'VALIDATION', `${label} cần từ 1 đến 1000 ký tự.`);
  }
  return note;
}

async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function transition(client, { id, actorId, from, to, action, note }) {
  const result = await client.query(
    `UPDATE fintrust.organizations SET status=$3
      WHERE id=$1 AND status=$2 AND ($2 NOT IN ('DRAFT','PENDING_VERIFICATION')
        OR NOT EXISTS (SELECT 1 FROM fintrust.lender_onboarding WHERE organization_id=$1))
      RETURNING id,name,status`,
    [id, from, to],
  );
  if (!result.rowCount) {
    const exists = await client.query('SELECT 1 FROM fintrust.organizations WHERE id=$1', [id]);
    if (!exists.rowCount) throw new AuthApiError(404, 'NOT_FOUND', 'Không tìm thấy tổ chức.');
    throw new AuthApiError(409, 'INVALID_STATE', 'Trạng thái tổ chức đã đổi hoặc không hỗ trợ thao tác này.');
  }
  await client.query(
    `INSERT INTO fintrust.audit_events(actor_user_id,organization_id,action,target_id,organization_review_note)
       VALUES($1,$2,$3,$2,$4)`,
    [actorId, id, action, note],
  );
  return organizationDto(result.rows[0]);
}

export function createOrganizationService(pool) {
  return {
    async current(session) {
      requireRole(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
      const result = await pool.query(
        'SELECT id,name,status FROM fintrust.organizations WHERE id=$1',
        [session.organizationId],
      );
      if (!result.rowCount) throw new AuthApiError(404, 'NOT_FOUND', 'Không tìm thấy tổ chức.');
      return organizationDto(result.rows[0]);
    },

    async listForReview(session) {
      requireRole(session, ['PLATFORM_ADMIN']);
      const result = await pool.query(
        `SELECT o.id,o.name,o.status,review.organization_review_note AS submission_summary
           FROM fintrust.organizations o
           LEFT JOIN LATERAL (
             SELECT organization_review_note FROM fintrust.audit_events
             WHERE target_id=o.id AND action='ORGANIZATION_SUBMITTED'
             ORDER BY created_at DESC,id DESC LIMIT 1
           ) review ON true
           WHERE o.status IN ('ACTIVE','SUSPENDED','CLOSED')
              OR NOT EXISTS (SELECT 1 FROM fintrust.lender_onboarding b WHERE b.organization_id=o.id)
           ORDER BY (o.status='PENDING_VERIFICATION') DESC,o.name,o.id`,
      );
      return result.rows.map(organizationDto);
    },

    async submit(session, input) {
      requireRole(session, ['LENDER_OWNER']);
      const note = reviewNote(input.summary, 'Nội dung xác minh');
      return transaction(pool, (client) => transition(client, {
        id: session.organizationId,
        actorId: session.userId,
        from: 'DRAFT',
        to: 'PENDING_VERIFICATION',
        action: 'ORGANIZATION_SUBMITTED',
        note,
      }));
    },

    async decide(session, id, input, requestKey) {
      requireRole(session, ['PLATFORM_ADMIN']);
      if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
        throw new AuthApiError(404, 'NOT_FOUND', 'Không tìm thấy tổ chức.');
      }
      const states = transitions.get(input.action);
      if (!states) throw new AuthApiError(422, 'VALIDATION', 'Quyết định không hợp lệ.');
      const note = reviewNote(input.reason, 'Lý do quyết định');
      if (typeof requestKey !== 'string' || !requestKey.trim() || requestKey.length > 120) {
        throw new AuthApiError(422, 'VALIDATION', 'Thiếu hoặc sai định dạng Idempotency-Key.');
      }
      const operation = 'organization.decision';
      const requestHash = createHash('sha256').update(JSON.stringify([input.action, note])).digest();
      return transaction(pool, async (client) => {
        const scope = [session.userId, id, operation, requestKey];
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [JSON.stringify(scope)]);
        const replay = await client.query(
          `SELECT request_hash,response FROM fintrust.idempotency_requests
            WHERE actor_id=$1 AND scope_key=$2 AND operation=$3 AND request_key=$4`,
          scope,
        );
        if (replay.rowCount) {
          if (!requestHash.equals(replay.rows[0].request_hash)) {
            throw new AuthApiError(409, 'IDEMPOTENCY_CONFLICT', 'Mã thao tác đã dùng cho quyết định khác.');
          }
          return replay.rows[0].response;
        }
        const [from, to] = states;
        const result = await transition(client, {
          id,
          actorId: session.userId,
          from,
          to,
          action: `ORGANIZATION_${input.action}`,
          note,
        });
        await client.query(
          `INSERT INTO fintrust.idempotency_requests(actor_id,scope_key,operation,request_key,request_hash,response)
             VALUES($1,$2,$3,$4,$5,$6)`,
          [...scope, requestHash, result],
        );
        return result;
      });
    },
  };
}
