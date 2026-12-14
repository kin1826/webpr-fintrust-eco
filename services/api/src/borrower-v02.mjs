import { audit, fail, first, idempotent, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';

const policy = 'DEMO-1';
const bankScopes = ['balances', 'transactions'];
const bankSourceVersion = 'mock-bank-v1';
const bankConsent = `purpose='BANK_READ' AND policy_version=$2
  AND scopes @> $3::text[]`;
const currentConsent = 'revoked_at IS NULL AND granted_at<=statement_timestamp() AND expires_at>statement_timestamp()';

export function borrowerId(session) {
  if (session.role !== 'BORROWER') fail(403, 'FORBIDDEN', 'Chỉ người vay được thực hiện thao tác này.');
  return session.userId;
}

export function requireVerified(borrower) {
  if (borrower.identity_status !== 'VERIFIED') {
    fail(422, 'PRECONDITION_FAILED', 'Cần xác minh CCCD mô phỏng trước khi tiếp tục.');
  }
}

export async function lockBorrower(db, userId, lock = 'FOR UPDATE') {
  const borrower = await first(db, `SELECT b.user_id,b.identity_status,b.identity_profile_version,
      b.legacy_identity_allowed OR (b.profile_version=0 AND u.fixture_key IS NOT NULL) AS legacy_identity_allowed
    FROM fintrust.borrowers b JOIN fintrust.users u ON u.id=b.user_id WHERE b.user_id=$1 ${lock} OF b`, [userId]);
  if (!borrower) missing();
  return borrower;
}

async function onboarding(db, userId) {
  const row = await first(db, `
    SELECT b.identity_status,
      coalesce((
        SELECT CASE WHEN ${currentConsent} THEN 'ACTIVE'
                    WHEN revoked_at IS NOT NULL THEN 'REVOKED' ELSE 'EXPIRED' END
          FROM fintrust.consents
         WHERE borrower_id=b.user_id AND ((${bankConsent}) OR (purpose='BANK_READ' AND policy_version IN ('FINTRUST-BANK-DEMO-1','FINTRUST-BANK-DEMO-2')))
           AND granted_at<=statement_timestamp()
         ORDER BY (${currentConsent}) DESC,granted_at DESC,id LIMIT 1
      ),'MISSING') AS consent_status,
      EXISTS (
        SELECT 1 FROM fintrust.financial_snapshots s JOIN fintrust.bank_accounts a
          ON a.id=s.bank_account_id AND a.borrower_id=s.borrower_id
        JOIN fintrust.consents c ON c.id=s.bank_read_consent_id
        WHERE s.borrower_id=b.user_id AND a.linked
          AND (a.demo_account_ref IS NULL OR (c.revoked_at IS NULL AND c.expires_at>statement_timestamp()))
      ) AS synced,
      coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id',a.id,'label','Tài khoản ngân hàng mô phỏng •••• ' || right(a.account_mask,4),
          'accountMask',a.account_mask,
          'linked',a.linked AND (a.demo_account_ref IS NULL OR demo.active),
          'primary',a.is_primary AND (a.demo_account_ref IS NULL OR demo.active)
        ) ORDER BY a.is_primary DESC,a.id)
        FROM fintrust.bank_accounts a
        CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1
          FROM fintrust.demo_bank_links l JOIN fintrust.consents c ON c.id=l.consent_id
          WHERE l.account_id=a.id AND c.revoked_at IS NULL AND c.expires_at>statement_timestamp()) AS active) demo
        WHERE a.borrower_id=b.user_id
      ),'[]'::jsonb) AS accounts
    FROM fintrust.borrowers b WHERE b.user_id=$1`, [userId, policy, bankScopes]);
  if (!row) missing();
  return {
    identityStatus: row.identity_status,
    consentStatus: row.consent_status,
    syncStatus: row.synced ? 'SYNCED' : 'NOT_SYNCED',
    accounts: row.accounts
  };
}

function consentInput(input) {
  const { purpose, recipientOrganizationId, policyVersion, scopes } = input;
  if (Object.keys(input).length !== 4 || purpose !== 'BANK_READ' || recipientOrganizationId !== null
    || policyVersion !== policy || !Array.isArray(scopes) || scopes.length !== bankScopes.length
    || !bankScopes.every(scope => scopes.includes(scope))) {
    invalid('Consent ngân hàng mô phỏng không đúng policy hoặc phạm vi.');
  }
  return [purpose, recipientOrganizationId, policyVersion, bankScopes];
}

async function createMockSnapshot(db, userId, accountId, consentId) {
  const source = `${bankSourceVersion}:${accountId}`;
  // Fixture values are fully synthetic. The missing-data fixture stays missing.
  const snapshot = await first(db, `
    INSERT INTO fintrust.financial_snapshots
      (borrower_id,source_version,captured_at,synthetic_inputs,bank_account_id,bank_read_consent_id)
    SELECT u.id,$2,statement_timestamp(),
           CASE WHEN u.fixture_key='user-borrower-missing' THEN '{"monthlyIncomeVnd":null}'::jsonb
                ELSE '{"monthlyIncomeVnd":15000000,"monthlyExpenseVnd":9000000,"monthlyDebtPaymentVnd":2000000,
                       "essentialExpenseVnd":6500000,"liquidAssetsVnd":25000000,"incomeCv":0.2}'::jsonb END,
           $3,$4
      FROM fintrust.users u WHERE u.id=$1
    ON CONFLICT (borrower_id,source_version) DO NOTHING RETURNING id,synthetic_inputs`,
  [userId, source, accountId, consentId]);
  if (!snapshot) return;
  await audit(db, userId, null, 'MOCK_BANK_SNAPSHOT_CAPTURED', snapshot.id);
  const ready = snapshot.synthetic_inputs.monthlyIncomeVnd != null;
  // Use the existing synthetic persona score. No production model is active.
  await db.query(`INSERT INTO fintrust.fts_assessments
    (borrower_id,snapshot_id,model_version,readiness,score,assessed_at,is_fixture)
    VALUES ($1,$2,'FTS-DEMO-0.1',$3,$4,clock_timestamp(),true)`,
    [userId,snapshot.id,ready ? 'READY' : 'INSUFFICIENT_DATA',ready ? 82 : null]);
}

export function createBorrowerService(pool) {
  return {
    current(session) {
      return onboarding(pool, borrowerId(session));
    },

    async score(session, db = pool) {
      const userId = borrowerId(session);
      const row = await first(db,`SELECT f.score,f.readiness,f.assessed_at
        FROM fintrust.fts_assessments f JOIN fintrust.financial_snapshots s ON s.id=f.snapshot_id
        JOIN fintrust.bank_accounts a ON a.id=s.bank_account_id AND a.linked
        WHERE f.borrower_id=$1 AND f.is_fixture ORDER BY f.assessed_at DESC,f.id DESC LIMIT 1`,[userId]);
      return {score:row?.score == null ? null : Number(row.score),
        readiness:row?.readiness ?? 'INSUFFICIENT_DATA',assessedAt:row?.assessed_at.toISOString() ?? null};
    },

    verify(session, input) {
      const userId = borrowerId(session);
      if (Object.keys(input).length !== 1 || !['PASS', 'RETRY'].includes(input.scenario)) invalid('Kịch bản CCCD không hợp lệ.');
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId);
        if (!borrower.legacy_identity_allowed) state('Hãy xác minh qua phiên ghi nhận hai mặt căn cước.');
        const status = input.scenario === 'PASS' ? 'VERIFIED' : 'RETRY_REQUIRED';
        if (borrower.identity_status !== 'VERIFIED' && borrower.identity_status !== status) {
          await db.query(`UPDATE fintrust.borrowers SET identity_status=$2,
            identity_verified_at=CASE WHEN $2='VERIFIED' THEN statement_timestamp() END WHERE user_id=$1`, [userId, status]);
          await audit(db, userId, null, status === 'VERIFIED' ? 'MOCK_IDENTITY_VERIFIED' : 'MOCK_IDENTITY_RETRY', userId);
        }
        if (status === 'VERIFIED') {
          await db.query(`INSERT INTO fintrust.bank_accounts(borrower_id,account_mask)
            SELECT $1,'****0001' WHERE NOT EXISTS (SELECT 1 FROM fintrust.bank_accounts WHERE borrower_id=$1)`, [userId]);
        }
        return onboarding(db, userId);
      });
    },

    consent(session, input, key) {
      const userId = borrowerId(session);
      const normalized = consentInput(input);
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId);
        requireVerified(borrower);
        if (!borrower.legacy_identity_allowed) state('Hãy dùng phiên liên kết ngân hàng mẫu.');
        return idempotent(db, { actor: userId, scope: userId, operation: 'borrower.bank-consent', key, input: normalized }, async () => {
          const current = await first(db, `SELECT id,expires_at FROM fintrust.consents
            WHERE borrower_id=$1 AND ${bankConsent} AND ${currentConsent}
            ORDER BY granted_at DESC,id LIMIT 1 FOR SHARE`, [userId, policy, bankScopes]);
          if (current) return { id: current.id, expiresAt: current.expires_at.toISOString() };
          const granted = await first(db, `
            INSERT INTO fintrust.consents(borrower_id,purpose,policy_version,scopes,granted_at,expires_at)
            VALUES($1,'BANK_READ',$2,$3,statement_timestamp(),statement_timestamp()+interval '30 days')
            RETURNING id,expires_at`, [userId, policy, bankScopes]);
          await audit(db, userId, null, 'MOCK_BANK_CONSENT_GRANTED', granted.id);
          return { id: granted.id, expiresAt: granted.expires_at.toISOString() };
        });
      });
    },

    link(session, accountId, input, key) {
      const userId = borrowerId(session);
      if (!uuid(accountId)) missing();
      const { consentId, primary } = input;
      if (Object.keys(input).length !== 2 || !uuid(consentId) || typeof primary !== 'boolean') invalid('Thông tin liên kết không hợp lệ.');
      const accountKey = accountId.toLowerCase();
      const consentKey = consentId.toLowerCase();
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId);
        const account = await first(db, `SELECT id,linked,is_primary,demo_account_ref FROM fintrust.bank_accounts
          WHERE id=$1 AND borrower_id=$2 FOR UPDATE`, [accountKey, userId]);
        if (!account) missing();
        const consent = await first(db, `SELECT (${bankConsent} AND ${currentConsent}) AS valid
          FROM fintrust.consents WHERE id=$1 AND borrower_id=$4 FOR SHARE`, [consentKey, policy, bankScopes, userId]);
        if (!consent) missing();
        requireVerified(borrower);
        if (!borrower.legacy_identity_allowed || account.demo_account_ref) state('Hãy dùng phiên liên kết ngân hàng mẫu.');
        if (!consent.valid) fail(422, 'PRECONDITION_FAILED', 'Cần consent ngân hàng còn hiệu lực.');
        return idempotent(db, { actor: userId, scope: userId, operation: 'borrower.bank-link', key, input: [accountKey, consentKey, primary] }, async () => {
          if (primary) await db.query(`UPDATE fintrust.bank_accounts SET is_primary=false
            WHERE borrower_id=$1 AND id<>$2 AND is_primary`, [userId, accountKey]);
          if (!account.linked || account.is_primary !== primary) {
            await db.query('UPDATE fintrust.bank_accounts SET linked=true,is_primary=$1 WHERE id=$2', [primary, accountKey]);
            await audit(db, userId, null, 'MOCK_BANK_ACCOUNT_LINKED', accountKey);
          }
          try {
            await createMockSnapshot(db, userId, accountKey, consentKey);
          } catch (error) {
            if (error.code === '23514') fail(422, 'PRECONDITION_FAILED', 'Cần consent ngân hàng còn hiệu lực.');
            throw error;
          }
          return onboarding(db, userId);
        });
      });
    }
  };
}
