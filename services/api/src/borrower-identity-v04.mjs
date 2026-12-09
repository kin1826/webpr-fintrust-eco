import { borrowerId } from './borrower-v02.mjs';
import { digest, audit, fail, first, invalid, missing, state, transaction, uuid } from './phase04-db.mjs';

const dateInVietnam = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const profileColumns = `user_id, full_name, to_char(date_of_birth,'YYYY-MM-DD') AS date_of_birth,
  phone, occupation_summary, profile_version, identity_profile_version, identity_status, identity_verified_at`;
const sessionColumns = `id, profile_version, full_name, to_char(date_of_birth,'YYYY-MM-DD') AS date_of_birth,
  front_captured, back_captured, expires_at, verified_at, cancelled_at, expires_at<=statement_timestamp() AS expired`;

function profileData(row) {
  return {
    fullName: row.full_name,
    dateOfBirth: row.date_of_birth,
    phone: row.phone,
    occupationSummary: row.occupation_summary,
    profileVersion: row.profile_version
  };
}

function profileInput(input) {
  const fields = ['fullName', 'dateOfBirth', 'phone', 'occupationSummary'];
  if (Object.keys(input).length !== fields.length || !fields.every(field => typeof input[field] === 'string')) {
    invalid('Hồ sơ phải có fullName, dateOfBirth, phone và occupationSummary dạng chuỗi.');
  }
  const fullName = input.fullName.trim().normalize('NFC');
  const occupationSummary = input.occupationSummary.trim().normalize('NFC');
  const dateOfBirth = input.dateOfBirth.trim();
  const rawPhone = input.phone.trim();
  if (!fullName || fullName.length > 120 || !occupationSummary || occupationSummary.length > 240
    || fullName.includes('\0') || occupationSummary.includes('\0')) {
    invalid('Họ tên phải có 1–120 ký tự và nghề nghiệp phải có 1–240 ký tự.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || dateOfBirth < '0001-01-01'
    || dateOfBirth > dateInVietnam.format(new Date()) || new Date(dateOfBirth).toJSON()?.slice(0, 10) !== dateOfBirth) {
    invalid('Ngày sinh phải là ngày hợp lệ theo YYYY-MM-DD và không được ở tương lai.');
  }
  if (!/^\+?\d(?:[ .-]*\d)*$/.test(rawPhone)) invalid('Số điện thoại di động Việt Nam không hợp lệ.');
  const phone = rawPhone.replace(/[ .-]/g, '').replace(/^(?:0|84)/, '+84');
  if (!/^\+84[35789]\d{8}$/.test(phone)) invalid('Số điện thoại di động Việt Nam không hợp lệ.');
  return [fullName, dateOfBirth, phone, occupationSummary];
}

async function readBorrower(db, userId, lock = '') {
  const row = await first(db, `SELECT ${profileColumns} FROM fintrust.borrowers WHERE user_id=$1 ${lock}`, [userId]);
  if (!row) missing();
  return row;
}

function sessionStatus(row, borrower) {
  if (row.cancelled_at) return 'CANCELLED';
  if (row.profile_version < borrower.identity_profile_version) return 'STALE';
  if (row.verified_at) return 'VERIFIED';
  return row.expired ? 'EXPIRED' : 'PENDING';
}

function sessionData(row, borrower) {
  const status = sessionStatus(row, borrower);
  const showPreview = ['PENDING', 'VERIFIED'].includes(status) && row.front_captured && row.back_captured;
  const sampleDigits = digest(borrower.user_id).readBigUInt64BE() % 10000000000n;
  return {
    id: row.id,
    profileVersion: row.profile_version,
    status,
    frontCaptured: row.front_captured,
    backCaptured: row.back_captured,
    preview: showPreview ? {
      fullName: row.full_name,
      dateOfBirth: row.date_of_birth,
      sampleIdentityNumber: '04' + sampleDigits.toString().padStart(10, '0')
    } : null,
    expiresAt: row.expires_at.toISOString(),
    verifiedAt: status === 'VERIFIED' ? row.verified_at.toISOString() : null
  };
}

function stale() {
  fail(409, 'PROFILE_VERSION_STALE', 'Hồ sơ đã thay đổi. Hãy đọc lại hồ sơ và tạo phiên mới.');
}

function requirePending(status) {
  if (status === 'STALE') stale();
  if (status === 'EXPIRED') fail(409, 'IDENTITY_SESSION_EXPIRED', 'Phiên xác minh đã hết hạn.');
  if (status !== 'PENDING') state('Phiên xác minh đã đóng.');
}

function latestSession(db, borrower, { pendingOnly = false } = {}) {
  return first(db, `SELECT ${sessionColumns} FROM fintrust.borrower_identity_sessions
    WHERE borrower_id=$1 AND profile_version >= $2 AND cancelled_at IS NULL
      AND ${pendingOnly ? 'verified_at IS NULL AND expires_at>statement_timestamp()' : '(verified_at IS NOT NULL OR expires_at>statement_timestamp())'}
    ORDER BY (verified_at IS NOT NULL) DESC,created_at DESC,id DESC LIMIT 1`, [borrower.user_id, borrower.identity_profile_version]);
}

function requireTrue(input, field) {
  if (Object.keys(input).length !== 1 || input[field] !== true) invalid(`Cần gửi ${field}: true.`);
}

export function createBorrowerIdentityService(pool) {
  function withSession(session, id, operation, write = false) {
    const userId = borrowerId(session);
    if (!uuid(id)) missing();
    return transaction(pool, async db => {
      const borrower = await readBorrower(db, userId, write ? 'FOR UPDATE' : 'FOR SHARE');
      const row = await first(db, `SELECT ${sessionColumns} FROM fintrust.borrower_identity_sessions
        WHERE id=$1 AND borrower_id=$2`, [id, userId]);
      if (!row) missing();
      return operation(db, borrower, row);
    });
  }

  return {
    async profile(session) {
      return profileData(await readBorrower(pool, borrowerId(session)));
    },

    saveProfile(session, input) {
      const userId = borrowerId(session);
      const values = profileInput(input);
      return transaction(pool, async db => {
        const row = await readBorrower(db, userId, 'FOR UPDATE');
        const current = [row.full_name, row.date_of_birth, row.phone, row.occupation_summary];
        if (values.every((value, index) => value === current[index])) {
          return profileData(row);
        }
        const identityChanged = row.full_name !== values[0] || row.date_of_birth !== values[1];
        const saved = await first(db, `UPDATE fintrust.borrowers SET full_name=$2,date_of_birth=$3,phone=$4,
          occupation_summary=$5,profile_version=profile_version+1,legacy_identity_allowed=false,
          identity_profile_version=CASE WHEN $6 THEN profile_version+1 ELSE identity_profile_version END,
          identity_status=CASE WHEN $6 THEN 'UNVERIFIED' ELSE identity_status END,
          identity_verified_at=CASE WHEN $6 THEN NULL ELSE identity_verified_at END
          WHERE user_id=$1 RETURNING ${profileColumns}`, [userId, ...values, identityChanged]);
        return profileData(saved);
      });
    },

    status(session) {
      const userId = borrowerId(session);
      return transaction(pool, async db => {
        const borrower = await readBorrower(db, userId, 'FOR SHARE');
        const row = await latestSession(db, borrower);
        return {
          identityStatus: borrower.identity_status,
          verifiedAt: borrower.identity_verified_at?.toISOString() ?? null,
          session: row ? sessionData(row, borrower) : null
        };
      });
    },

    start(session, input) {
      const userId = borrowerId(session);
      if (Object.keys(input).length !== 1 || !Number.isSafeInteger(input.profileVersion) || input.profileVersion < 0) {
        invalid('profileVersion phải là số nguyên không âm.');
      }
      return transaction(pool, async db => {
        const borrower = await readBorrower(db, userId, 'FOR UPDATE');
        if (!borrower.profile_version) fail(422, 'PRECONDITION_FAILED', 'Cần lưu hồ sơ trước khi xác minh.');
        if (input.profileVersion !== borrower.profile_version) stale();
        const current = await latestSession(db, borrower, { pendingOnly: true });
        if (current) return sessionData(current, borrower);
        const row = await first(db, `INSERT INTO fintrust.borrower_identity_sessions
          (borrower_id,profile_version,full_name,date_of_birth) VALUES ($1,$2,$3,$4)
          RETURNING ${sessionColumns}`, [userId, borrower.profile_version, borrower.full_name, borrower.date_of_birth]);
        return sessionData(row, borrower);
      });
    },

    session(session, id) {
      return withSession(session, id, (_db, borrower, row) => sessionData(row, borrower));
    },

    capture(session, id, side, input) {
      return withSession(session, id, async (db, borrower, row) => {
        if (!['front', 'back'].includes(side)) missing();
        requireTrue(input, 'captured');
        requirePending(sessionStatus(row, borrower));
        const column = side === 'front' ? 'front_captured' : 'back_captured';
        const updated = await first(db, `UPDATE fintrust.borrower_identity_sessions
          SET ${column}=true WHERE id=$1 AND statement_timestamp()<expires_at RETURNING ${sessionColumns}`, [row.id]);
        if (!updated) requirePending('EXPIRED');
        return sessionData(updated, borrower);
      }, true);
    },

    complete(session, id, input) {
      return withSession(session, id, async (db, borrower, row) => {
        requireTrue(input, 'confirmed');
        const status = sessionStatus(row, borrower);
        if (status === 'VERIFIED') return sessionData(row, borrower);
        requirePending(status);
        if (!row.front_captured || !row.back_captured) {
          fail(422, 'PRECONDITION_FAILED', 'Cần ghi nhận cả hai mặt căn cước trước khi xác nhận.');
        }
        const updated = await first(db, `UPDATE fintrust.borrower_identity_sessions SET verified_at=statement_timestamp()
          WHERE id=$1 AND statement_timestamp()<expires_at RETURNING ${sessionColumns}`, [row.id]);
        if (!updated) requirePending('EXPIRED');
        await db.query(`UPDATE fintrust.borrowers b SET identity_status='VERIFIED',identity_verified_at=s.verified_at
          FROM fintrust.borrower_identity_sessions s WHERE b.user_id=s.borrower_id AND s.id=$1`, [row.id]);
        await audit(db, borrower.user_id, null, 'MOCK_IDENTITY_VERIFIED', row.id);
        return sessionData(updated, borrower);
      }, true);
    },

    cancel(session, id, input) {
      return withSession(session, id, async (db, borrower, row) => {
        if (Object.keys(input).length) invalid('Body hủy phiên phải rỗng.');
        const status = sessionStatus(row, borrower);
        if (status === 'CANCELLED') return sessionData(row, borrower);
        requirePending(status);
        const updated = await first(db, `UPDATE fintrust.borrower_identity_sessions SET cancelled_at=statement_timestamp()
          WHERE id=$1 AND statement_timestamp()<expires_at RETURNING ${sessionColumns}`, [row.id]);
        if (!updated) requirePending('EXPIRED');
        return sessionData(updated, borrower);
      }, true);
    }
  };
}
