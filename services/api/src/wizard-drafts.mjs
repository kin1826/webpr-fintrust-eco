import { borrowerId } from './borrower-v02.mjs';
import { first, invalid, missing, operatorRoles, tenant, transaction, uuid } from './phase04-db.mjs';

const maxDraftBytes = 48 * 1024;
const maxClockOffsetMs = 24 * 60 * 60 * 1000;

function dto(row) {
  return row ? { revision: Number(row.revision), data: row.payload } : null;
}

export function createWizardDrafts(pool) {
  return (session, scope, id, input) => transaction(pool, async db => {
    const lender = scope === 'LENDER_PACKAGE';
    if (id !== 'new' || !lender) {
      if (!uuid(id)) missing();
      id = id.toLowerCase();
    }
    let key = id;
    if (lender) {
      const org = await tenant(db, session, operatorRoles);
      if (id !== 'new' && !(await first(db, 'SELECT 1 FROM fintrust.packages WHERE id=$1 AND organization_id=$2', [id, org.id]))) missing();
      key = `${org.id}:${id}`;
    } else {
      borrowerId(session);
      if (!(await first(db, 'SELECT 1 FROM fintrust.package_versions WHERE id=$1', [id]))) missing();
    }
    const args = [session.userId, scope, key];
    const existing = () => first(db, `SELECT revision,payload FROM fintrust.wizard_drafts
      WHERE user_id=$1 AND scope=$2 AND draft_key=$3`, args);
    if (input === undefined) return dto(await existing());
    const { revision, data } = input;
    if (!Number.isSafeInteger(revision) || revision <= 0 || revision > Date.now() + maxClockOffsetMs ||
        (data !== null && (!data || typeof data !== 'object' || Array.isArray(data) ||
          ![1,2,3,4,5].includes(data.step) || (!lender && !uuid(data.requestId)))) ||
        Buffer.byteLength(JSON.stringify(data ?? null)) > maxDraftBytes) {
      invalid('Dữ liệu bản nháp không hợp lệ hoặc vượt quá dung lượng cho phép.');
    }
    if (!lender && data) {
      // A save in flight when the borrower submits must not restore that draft.
      await db.query('SELECT 1 FROM fintrust.borrowers WHERE user_id=$1 FOR UPDATE', [session.userId]);
      const submitted = await first(db, `SELECT 1 FROM fintrust.idempotency_requests
        WHERE actor_id=$1 AND scope_key=$1::uuid::text AND operation='application.submit' AND request_key=$2`,
      [session.userId, data.requestId]);
      if (submitted) return dto(await existing()) ?? { revision, data: null };
    }
    const updated = await first(db, `INSERT INTO fintrust.wizard_drafts(user_id,scope,draft_key,revision,payload)
      VALUES($1,$2,$3,$4,$5)
      ON CONFLICT (user_id,scope,draft_key) DO UPDATE
        SET revision=excluded.revision,payload=excluded.payload,updated_at=clock_timestamp()
        WHERE fintrust.wizard_drafts.revision < excluded.revision
      RETURNING revision,payload`, [...args, revision, data]);
    return dto(updated ?? await existing());
  });
}

export async function clearSubmittedLoanWizard(db, borrower, version, requestId) {
  await db.query(`UPDATE fintrust.wizard_drafts SET payload=NULL,updated_at=clock_timestamp()
    WHERE user_id=$1 AND scope='BORROWER_APPLICATION' AND draft_key=$2 AND payload->>'requestId'=$3`,
  [borrower, version, requestId]);
}
