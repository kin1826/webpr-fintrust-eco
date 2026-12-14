import { borrowerId, lockBorrower, requireVerified } from './borrower-v02.mjs';
import { audit, fail, first, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';

export const bankPolicy = 'FINTRUST-BANK-DEMO-2';
const scopes = ['monthlyEssentialExpenseVnd', 'hasDebt', 'outstandingDebtVnd', 'remainingDebtMonths', 'monthlyIncomeHistoryVnd',
  'monthlyExpenseExcludingDebtVnd', 'reserveBalanceVnd', 'monthlyDebtPaymentVnd'];
const consent = {
  policyVersion: bankPolicy,
  durationDays: 30,
  scopes,
  purpose: 'Tính điểm sức khỏe tài chính mô phỏng',
  access: 'FinTrust xử lý dữ liệu mẫu. Đối tác xem kết quả theo quyền chia sẻ của từng hồ sơ vay.',
  revocation: 'Hủy liên kết trong Tài khoản để ngừng sử dụng nguồn dữ liệu này.'
};

const linkFrom = `FROM fintrust.demo_bank_links l
  JOIN fintrust.consents c ON c.id=l.consent_id
  JOIN fintrust.bank_accounts a ON a.id=l.account_id AND a.borrower_id=l.borrower_id
  JOIN fintrust.demo_bank_accounts d ON d.ref=a.demo_account_ref
  JOIN fintrust.demo_banks b ON b.code=d.bank_code`;
const linkFields = `l.*, a.demo_account_ref,a.account_mask,b.code AS bank_code,b.name AS bank_name,c.expires_at,c.policy_version,
  CASE WHEN c.revoked_at IS NOT NULL THEN 'CANCELLED' WHEN c.expires_at<=statement_timestamp() THEN 'EXPIRED'
       ELSE 'LINKED' END AS status`;
const sessionFrom = `FROM fintrust.demo_bank_link_sessions s
  JOIN fintrust.demo_bank_accounts d ON d.ref=s.demo_account_ref JOIN fintrust.demo_banks b ON b.code=d.bank_code`;
const sessionFields = `s.*,b.code AS bank_code,b.name AS bank_name,'****' || right(d.account_number,4) AS account_mask,
  CASE WHEN s.link_id IS NOT NULL THEN 'CONFIRMED' WHEN s.cancelled_at IS NOT NULL THEN 'CANCELLED'
       WHEN s.expires_at<=statement_timestamp() THEN 'EXPIRED' ELSE 'PENDING' END AS status`;

function linkDto(row) {
  return {
    id: row.id, status: row.status, bankCode: row.bank_code, bankName: row.bank_name,
    accountMask: row.account_mask, payoutAccountId: row.account_id, consentId: row.consent_id,
    snapshotId: row.snapshot_id, linkedAt: row.linked_at.toISOString(),
    consentExpiresAt: row.expires_at.toISOString(), simulation: true,
    ftsConsentCurrent: row.policy_version === bankPolicy
  };
}

async function sessionDto(db, row) {
  return {
    id: row.id, status: row.status, bankCode: row.bank_code, bankName: row.bank_name, accountMask: row.account_mask,
    expiresAt: row.expires_at.toISOString(), simulation: true, consent,
    link: row.link_id ? linkDto(await readLink(db, row.borrower_id, row.link_id)) : null
  };
}

function readLink(db, userId, id) {
  return first(db, `SELECT ${linkFields} ${linkFrom} WHERE l.borrower_id=$1 AND l.id=$2`, [userId, id]);
}

function latestLink(db, userId) {
  return first(db, `SELECT ${linkFields} ${linkFrom} WHERE l.borrower_id=$1
    ORDER BY l.linked_at DESC,l.id DESC LIMIT 1`, [userId]);
}

function readSession(db, userId, id) {
  return first(db, `SELECT ${sessionFields} ${sessionFrom} WHERE s.borrower_id=$1 AND s.id=$2`, [userId, id]);
}

function requirePending(row) {
  if (row.status === 'EXPIRED') fail(409, 'BANK_LINK_SESSION_EXPIRED', 'Phiên liên kết đã hết hạn.');
  if (row.status !== 'PENDING') state('Phiên liên kết đã đóng.');
}

function accountAlreadyInUse() {
  fail(409, 'BANK_LINK_ALREADY_IN_USE', 'Tài khoản ngân hàng mẫu đang được người dùng khác liên kết. Vui lòng chọn tài khoản mẫu khác.');
}

function emptyBody(input) {
  if (Object.keys(input).length) invalid('Nội dung yêu cầu hủy phải rỗng.');
}

async function createLink(db, borrower, row) {
  const userId = borrower.user_id;
  const { id: consentId } = await first(db, `INSERT INTO fintrust.consents
    (borrower_id,purpose,scopes,policy_version,granted_at,expires_at)
    VALUES($1,'BANK_READ',$2,$3,statement_timestamp(),statement_timestamp()+($4 * interval '1 day')) RETURNING id`,
  [userId, scopes, bankPolicy, consent.durationDays]);
  await db.query(`UPDATE fintrust.bank_accounts SET is_primary=false WHERE borrower_id=$1 AND is_primary`, [userId]);
  const { id: accountId } = await first(db, `INSERT INTO fintrust.bank_accounts
    (borrower_id,demo_account_ref,account_mask,linked,is_primary)
    VALUES($1,$2,$3,true,true)
    ON CONFLICT (borrower_id,demo_account_ref) DO UPDATE SET linked=true,is_primary=true RETURNING id`,
  [userId, row.demo_account_ref, row.account_mask]);
  const snapshot = await first(db, `INSERT INTO fintrust.financial_snapshots
    (borrower_id,source_version,captured_at,synthetic_inputs,bank_account_id,bank_read_consent_id)
    SELECT $1,'demo-bank-v2:' || $4::uuid::text,statement_timestamp(),jsonb_build_object(
      'source',s.source,'sourceDate',s.source_date,'scenarioCode',s.code,'datasetVersion',s.version,
      'monthlyEssentialExpenseVnd',s.monthly_essential_expense_vnd::text,'hasDebt',s.has_debt,
      'outstandingDebtVnd',s.outstanding_debt_vnd::text,'remainingDebtMonths',s.remaining_debt_months,
      'monthlyIncomeVnd',s.monthly_income_vnd::text,
      'windowEndMonth',to_char(s.source_date-interval '1 month','YYYY-MM'),
      'monthlyIncomeHistoryVnd',s.monthly_income_history_vnd::text[],
      'monthlyExpenseExcludingDebtVnd',s.monthly_expense_excluding_debt_vnd::text,
      'reserveBalanceVnd',s.available_balance_vnd::text,
      'externalObligationRef',d.ref,
      'monthlyDebtPaymentVnd',s.monthly_debt_payment_vnd::text,
      'paymentStatus',s.payment_status,
      'paymentHistoryDaysLate',s.payment_history_days_late
    ),$3,$4 FROM fintrust.demo_bank_accounts d JOIN fintrust.synthetic_financial_scenarios s
      ON s.code=d.scenario_code AND s.version=2
    WHERE d.ref=$2 AND s.source_date IS NOT NULL RETURNING id`, [userId, row.demo_account_ref, accountId, consentId]);
  if (!snapshot) fail(503, 'TEMPORARILY_UNAVAILABLE', 'Dữ liệu ngân hàng mẫu chưa sẵn sàng.');
  const { id } = await first(db, `INSERT INTO fintrust.demo_bank_links(borrower_id,account_id,consent_id,snapshot_id)
    VALUES($1,$2,$3,$4) RETURNING id`, [userId, accountId, consentId, snapshot.id]);
  await audit(db, userId, null, 'DEMO_BANK_LINKED', id);
  return id;
}

export function createBankLinkService(pool) {
  function withSession(session, id, operation) {
    const userId = borrowerId(session);
    if (!uuid(id)) missing();
    return transaction(pool, async db => {
      const borrower = await lockBorrower(db, userId);
      const row = await readSession(db, userId, id);
      if (!row) missing();
      return operation(db, borrower, row);
    });
  }

  return {
    async banks(session) {
      borrowerId(session);
      const { rows } = await pool.query(`SELECT b.code,b.name,
        coalesce(jsonb_agg(jsonb_build_object('accountNumber',d.account_number,'scenarioCode',d.scenario_code,'label',d.label)
          ORDER BY d.scenario_code) FILTER (WHERE d.ref IS NOT NULL),'[]'::jsonb) AS accounts
        FROM fintrust.demo_banks b LEFT JOIN fintrust.demo_bank_accounts d ON d.bank_code=b.code
        GROUP BY b.code ORDER BY b.display_order,b.code`);
      return { banks: rows.map(row => ({ code: row.code, name: row.name, simulation: true, sampleAccounts: row.accounts })) };
    },

    status(session) {
      const userId = borrowerId(session);
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId, 'FOR SHARE');
        const link = await latestLink(db, userId);
        const pending = await first(db, `SELECT ${sessionFields} ${sessionFrom}
          WHERE s.borrower_id=$1 AND s.identity_profile_version=$2 AND s.link_id IS NULL
            AND s.cancelled_at IS NULL AND s.expires_at>statement_timestamp()
          ORDER BY s.created_at DESC,s.id DESC LIMIT 1`, [userId, borrower.identity_profile_version]);
        return {
          status: link?.status ?? 'NOT_LINKED', link: link ? linkDto(link) : null,
          pendingSession: pending ? await sessionDto(db, pending) : null
        };
      });
    },

    start(session, input) {
      const userId = borrowerId(session);
      const { bankCode, accountNumber } = input;
      if (Object.keys(input).length !== 2 || typeof bankCode !== 'string' || !/^[A-Z]{2,10}$/.test(bankCode)
        || typeof accountNumber !== 'string' || !/^[0-9]{10}$/.test(accountNumber)) {
        invalid('Cần mã ngân hàng và số tài khoản mẫu gồm 10 chữ số.');
      }
      return transaction(pool, async db => {
        const borrower = await lockBorrower(db, userId);
        requireVerified(borrower);
        const mapping = await first(db, 'SELECT ref FROM fintrust.demo_bank_accounts WHERE bank_code=$1 AND account_number=$2',
          [bankCode, accountNumber]);
        if (!mapping) fail(422, 'SAMPLE_ACCOUNT_NOT_FOUND', 'Số tài khoản mẫu không khớp với ngân hàng đã chọn.');
        const existing = await first(db, `SELECT 1
          FROM fintrust.bank_accounts a
          JOIN fintrust.demo_bank_links l ON (l.account_id,l.borrower_id)=(a.id,a.borrower_id)
          JOIN fintrust.consents c ON (c.id,c.borrower_id)=(l.consent_id,l.borrower_id)
          WHERE a.demo_account_ref=$1 AND a.borrower_id<>$2 AND a.linked
            AND c.revoked_at IS NULL AND c.granted_at<=statement_timestamp() AND c.expires_at>statement_timestamp()
          LIMIT 1`, [mapping.ref, userId]);
        if (existing) accountAlreadyInUse();
        const current = await first(db, `SELECT ${sessionFields} ${sessionFrom}
          WHERE s.borrower_id=$1 AND s.demo_account_ref=$2 AND s.identity_profile_version=$3
            AND s.link_id IS NULL AND s.cancelled_at IS NULL AND s.expires_at>statement_timestamp()
          ORDER BY s.created_at DESC,s.id DESC LIMIT 1`, [userId, mapping.ref, borrower.identity_profile_version]);
        if (current) return sessionDto(db, current);
        const { id } = await first(db, `INSERT INTO fintrust.demo_bank_link_sessions(borrower_id,demo_account_ref,identity_profile_version)
          VALUES($1,$2,$3) RETURNING id`, [userId, mapping.ref, borrower.identity_profile_version]);
        return sessionDto(db, await readSession(db, userId, id));
      });
    },

    async session(session, id) {
      const userId = borrowerId(session);
      if (!uuid(id)) missing();
      const row = await readSession(pool, userId, id);
      if (!row) missing();
      return sessionDto(pool, row);
    },

    confirm(session, id, input) {
      return withSession(session, id, async (db, borrower, row) => {
        if (Object.keys(input).length !== 2 || input.accepted !== true || typeof input.consentPolicyVersion !== 'string') {
          invalid('Cần xác nhận đồng ý và phiên bản quyền truy cập.');
        }
        if (input.consentPolicyVersion !== bankPolicy) fail(409, 'CONSENT_POLICY_STALE', 'Điều khoản đã đổi. Hãy mở lại màn cấp quyền.');
        const userId = borrower.user_id;
        if (row.link_id) return linkDto(await readLink(db, userId, row.link_id));
        requirePending(row);
        requireVerified(borrower);
        if (borrower.identity_profile_version !== row.identity_profile_version) {
          state('Hồ sơ căn cước đã đổi. Hãy tạo phiên liên kết mới.');
        }
        const current = await latestLink(db, userId);
        if (current?.status === 'LINKED' && current.demo_account_ref !== row.demo_account_ref) {
          fail(409, 'BANK_LINK_ACTIVE', 'Hãy hủy liên kết hiện tại trước khi đổi tài khoản mẫu.');
        }
        if (current?.status === 'EXPIRED') {
          await db.query('UPDATE fintrust.bank_accounts SET linked=false,is_primary=false WHERE id=$1 AND borrower_id=$2',
            [current.account_id, userId]);
        }
        let linkId;
        try {
          linkId = current?.status === 'LINKED' && current.policy_version === bankPolicy
            ? current.id : await createLink(db, borrower, row);
        } catch (error) {
          if (error.constraint === 'exclusive_demo_bank_link') accountAlreadyInUse();
          throw error;
        }
        const confirmed = await first(db, `UPDATE fintrust.demo_bank_link_sessions SET link_id=$1
          WHERE id=$2 AND borrower_id=$3 AND expires_at>statement_timestamp() RETURNING id`, [linkId, row.id, userId]);
        if (!confirmed) requirePending({ status: 'EXPIRED' });
        return linkDto(await readLink(db, userId, linkId));
      });
    },

    cancelSession(session, id, input) {
      return withSession(session, id, async (db, borrower, row) => {
        emptyBody(input);
        if (row.status === 'CANCELLED') return sessionDto(db, row);
        requirePending(row);
        const cancelled = await first(db, `UPDATE fintrust.demo_bank_link_sessions SET cancelled_at=statement_timestamp()
          WHERE id=$1 AND expires_at>statement_timestamp() RETURNING cancelled_at`, [row.id]);
        if (!cancelled) requirePending({ status: 'EXPIRED' });
        return sessionDto(db, { ...row, status: 'CANCELLED' });
      });
    },

    cancelLink(session, id, input) {
      const userId = borrowerId(session);
      if (!uuid(id)) missing();
      emptyBody(input);
      return transaction(pool, async db => {
        await lockBorrower(db, userId);
        const link = await readLink(db, userId, id);
        if (!link) missing();
        if (link.status !== 'LINKED') return linkDto(link);
        const current = await latestLink(db, userId);
        if (current?.id === link.id) {
          await db.query(`UPDATE fintrust.consents c SET revoked_at=statement_timestamp()
            FROM fintrust.demo_bank_links l WHERE c.id=l.consent_id AND l.account_id=$1
              AND c.borrower_id=$2 AND c.revoked_at IS NULL`, [link.account_id, userId]);
          await db.query('UPDATE fintrust.bank_accounts SET linked=false,is_primary=false WHERE id=$1 AND borrower_id=$2', [link.account_id, userId]);
        } else {
          await db.query(`UPDATE fintrust.consents SET revoked_at=statement_timestamp() WHERE id=$1 AND borrower_id=$2`, [link.consent_id, userId]);
        }
        await audit(db, userId, null, 'DEMO_BANK_LINK_CANCELLED', id);
        return linkDto({ ...link, status: 'CANCELLED' });
      });
    }
  };
}
