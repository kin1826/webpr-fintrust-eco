import { AuthApiError, isEmail, normalizeEmail } from './auth-v02.mjs';
import { inTransaction } from './email-otp.mjs';
import { formatOnboardingEmail, onboardingMailTitles, organizationMailPayload } from './email-templates.mjs';

const purpose = 'LENDER_EMAIL_VERIFICATION';
const documentKinds = ['LICENSE', 'REGISTRATION', 'REPRESENTATIVE_ID', 'AUTHORIZATION'];
const organizationKinds = ['BANK', 'FINANCE_COMPANY', 'OTHER_CREDIT_INSTITUTION'];
const decisions = {
  APPROVE: { status: 'ACTIVE', subject: onboardingMailTitles.approved },
  REQUEST_REVISION: { status: 'DRAFT', subject: 'Yêu cầu bổ sung hồ sơ tổ chức' },
  DECLINE: { status: 'REJECTED', subject: 'Hồ sơ tổ chức không được chấp thuận' },
};
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const validation = (message, fields) => new AuthApiError(422, 'VALIDATION', message, fields);
const forbidden = () => new AuthApiError(403, 'FORBIDDEN', 'Không có quyền truy cập hồ sơ.');
const missing = () => new AuthApiError(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ hoặc tài liệu.');
const locked = () => new AuthApiError(409, 'INVALID_STATE', 'Hồ sơ không hỗ trợ thao tác ở trạng thái hiện tại.');
const first = async (db, sql, values) => (await db.query(sql, values)).rows[0];

const profileFields = {
  name: 'Tên tổ chức', shortName: 'Tên viết tắt', kind: 'Loại tổ chức',
  registrationNumber: 'Mã số doanh nghiệp', taxNumber: 'Mã số thuế',
  supportEmail: 'Email hỗ trợ', phone: 'Số điện thoại', website: 'Website',
  province: 'Tỉnh/thành phố', address: 'Địa chỉ trụ sở',
};
const representativeFields = {
  name: 'Tên người đại diện', title: 'Chức vụ', email: 'Email công việc',
  phone: 'Số điện thoại', identityNumber: 'CCCD hoặc hộ chiếu',
};

function fields(input, labels) {
  const result = {};
  for (const key of Object.keys(labels)) {
    const value = input?.[key];
    if (value == null) continue;
    if (typeof value !== 'string' || value.length > 500) throw validation(`Kiểm tra trường ${labels[key]}.`);
    result[key] = value.trim();
  }
  return result;
}

function validateDetails(profile, representative) {
  const errors = {};
  for (const [key, label] of Object.entries(profileFields)) {
    if (!['taxNumber', 'website'].includes(key) && !profile[key]) errors[key] = `Nhập ${label}.`;
  }
  for (const [key, label] of Object.entries(representativeFields)) {
    if (!representative[key]) errors[`representative.${key}`] = `Nhập ${label}.`;
  }
  if (!organizationKinds.includes(profile.kind)) errors.kind = 'Chọn loại tổ chức hợp lệ.';
  if ((profile.name?.length ?? 0) > 120) errors.name = 'Tên tổ chức tối đa 120 ký tự.';
  for (const key of ['registrationNumber', 'taxNumber']) {
    if (profile[key] && !/^[\p{L}\d][\p{L}\d.\- /]{1,49}$/u.test(profile[key])) errors[key] = 'Mã định danh không hợp lệ.';
  }
  if (!isEmail(normalizeEmail(profile.supportEmail))) errors.supportEmail = 'Email hỗ trợ không hợp lệ.';
  if (!isEmail(normalizeEmail(representative.email))) errors['representative.email'] = 'Email công việc không hợp lệ.';
  const phone = /^\+?[\d ()-]{8,20}$/;
  if (!phone.test(profile.phone ?? '')) errors.phone = 'Số điện thoại không hợp lệ.';
  if (!phone.test(representative.phone ?? '')) errors['representative.phone'] = 'Số điện thoại không hợp lệ.';
  if (representative.identityNumber && !/^[\p{L}\d-]{5,30}$/u.test(representative.identityNumber)) {
    errors['representative.identityNumber'] = 'Số CCCD hoặc hộ chiếu không hợp lệ.';
  }
  if (profile.website) {
    try {
      const url = new URL(profile.website);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch {
      errors.website = 'Website cần URL http hoặc https hợp lệ.';
    }
  }
  if (Object.keys(errors).length) throw validation('Kiểm tra thông tin tổ chức và người đại diện.', errors);
}

function fileType(bytes) {
  if (bytes.subarray(0, 5).toString() === '%PDF-' && bytes.subarray(-1024).includes(Buffer.from('%%EOF'))) return 'application/pdf';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a','hex'))
      && bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex'))) return 'image/png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff','hex'))
      && bytes.subarray(-2).equals(Buffer.from('ffd9','hex'))) return 'image/jpeg';
  return null;
}

export function createLenderOnboarding(pool, otp, mail) {
  async function get(db, id, lock = false) {
    if (!uuid.test(id ?? '')) throw missing();
    const row = await first(db, `SELECT b.*,o.status,o.name,u.email,u.email_verified_at
      FROM fintrust.lender_onboarding b
      JOIN fintrust.organizations o ON o.id=b.organization_id
      JOIN fintrust.users u ON u.id=b.owner_id
      WHERE b.organization_id=$1 ${lock ? 'FOR UPDATE OF b,o' : ''}`, [id]);
    if (!row) throw missing();
    return row;
  }

  function owner(row, session) {
    if (session.role !== 'LENDER_OWNER' || session.userId !== row.owner_id
        || session.organizationId !== row.organization_id) throw forbidden();
  }

  function editable(row, session) {
    owner(row, session);
    if (!row.email_verified_at) throw forbidden();
    if (row.status !== 'DRAFT') throw locked();
  }

  async function documents(db, id) {
    const { rows } = await db.query(`SELECT id,kind,name,mime,octet_length(content) AS size,created_at AS "createdAt"
      FROM fintrust.lender_onboarding_documents WHERE organization_id=$1 AND current_version ORDER BY kind`, [id]);
    return rows;
  }

  function status(row) {
    if (!row.email_verified_at) return 'EMAIL_UNVERIFIED';
    if (row.revision_requested && row.status === 'DRAFT') return 'NEEDS_REVISION';
    return row.status;
  }

  function summary(row) {
    return { id: row.organization_id, name: row.profile.name || row.name, email: row.email,
      emailVerified: Boolean(row.email_verified_at), status: status(row), kind: row.profile.kind,
      submittedAt: row.submitted_at, version: row.submission_version };
  }

  async function details(row, admin) {
    const id = row.organization_id;
    const history = admin ? (await pool.query(`SELECT action,actor_user_id AS "actorId",organization_review_note AS reason,
      created_at AS "createdAt" FROM fintrust.audit_events WHERE organization_id=$1
      AND action IN ('ORGANIZATION_ONBOARDING_SUBMITTED','ORGANIZATION_ONBOARDING_APPROVE',
        'ORGANIZATION_ONBOARDING_REQUEST_REVISION','ORGANIZATION_ONBOARDING_DECLINE')
      ORDER BY created_at,id`, [id])).rows : [];
    const versions = admin ? (await pool.query(`SELECT version,snapshot,submitted_at AS "submittedAt"
      FROM fintrust.lender_onboarding_submissions WHERE organization_id=$1 ORDER BY version DESC`, [id])).rows : [];
    const latest = versions[0]?.snapshot;
    return { ...summary(row), step: row.step, decisionNote: row.decision_note,
      profile: admin && latest ? latest.profile : row.profile,
      representative: admin && latest ? latest.representative : row.representative,
      documents: admin && latest ? latest.documents : await documents(pool, id), history, versions,
      otp: !row.email_verified_at && !admin ? await otp.status({ userId: row.owner_id, email: row.email, purpose }) : null };
  }

  async function otpAccount(session, ip) {
    const row = await get(pool, session.organizationId);
    owner(row, session);
    return {
      account: { userId: row.owner_id, email: row.email, purpose, ip },
      check: async (db) => {
        const current = await get(db, row.organization_id, true);
        if (current.email !== row.email || current.email_verified_at || current.status !== 'DRAFT') throw locked();
      },
    };
  }

  async function record(db, row, session, action, note = null) {
    return first(db, `INSERT INTO fintrust.audit_events
      (actor_user_id,organization_id,action,target_id,organization_review_note) VALUES($1,$2,$3,$2,$4)
      RETURNING created_at`,
    [session.userId, row.organization_id, `ORGANIZATION_ONBOARDING_${action}`, note]);
  }

  async function enqueue(db, recipient, subject, message) {
    await db.query(`INSERT INTO fintrust.lender_onboarding_mail(recipient,subject,message)
      VALUES($1,$2,$3)`, [recipient, `FinTrust | ${subject}`, message]);
  }

  return {
    async sendCode(session, ip) {
      const { account, check } = await otpAccount(session, ip);
      return otp.send(account, check);
    },
    async verifyCode(session, ip, code) {
      const { account, check } = await otpAccount(session, ip);
      await otp.verify(account, code, check, (db, id) =>
        db.query('SELECT fintrust.mark_lender_onboarding_email_verified($1)', [id]));
      return { emailVerified: true };
    },
    async current(session) {
      const row = await get(pool, session.organizationId);
      owner(row, session);
      return details(row, false);
    },
    async save(session, input) {
      const row = await inTransaction(pool, async (db) => {
        const current = await get(db, session.organizationId, true);
        editable(current, session);
        const profile = { ...current.profile, ...fields(input.profile, profileFields) };
        const representative = { ...current.representative, ...fields(input.representative, representativeFields) };
        if (input.representative?.requiresAuthorization !== undefined) {
          representative.requiresAuthorization = input.representative.requiresAuthorization === true;
        }
        const step = [3,4,5].includes(input.step) ? input.step : current.step;
        await db.query(`UPDATE fintrust.lender_onboarding SET profile=$2,representative=$3,step=$4
          WHERE organization_id=$1`, [current.organization_id, profile, representative, step]);
        return { ...current, profile, representative, step };
      });
      return details(row, false);
    },
    async upload(session, kind, name, bytes) {
      if (!documentKinds.includes(kind)) throw validation('Loại tài liệu không hợp lệ.');
      const mime = fileType(bytes);
      if (!mime) throw validation('Chọn tệp PDF, PNG hoặc JPG hợp lệ.');
      const filename = String(name ?? '').replace(/[\\/\x00-\x1f\x7f]/g, '_').trim().slice(0, 180);
      if (!filename) throw validation('Thiếu tên tài liệu.');
      return inTransaction(pool, async (db) => {
        const row = await get(db, session.organizationId, true);
        editable(row, session);
        await db.query(`UPDATE fintrust.lender_onboarding_documents SET current_version=false
          WHERE organization_id=$1 AND kind=$2 AND current_version`, [row.organization_id, kind]);
        await db.query(`INSERT INTO fintrust.lender_onboarding_documents(organization_id,kind,name,mime,content)
          VALUES($1,$2,$3,$4,$5)`, [row.organization_id, kind, filename, mime, bytes]);
        return documents(db, row.organization_id);
      });
    },
    async remove(session, kind) {
      if (!documentKinds.includes(kind)) throw validation('Loại tài liệu không hợp lệ.');
      return inTransaction(pool, async (db) => {
        const row = await get(db, session.organizationId, true);
        editable(row, session);
        await db.query(`UPDATE fintrust.lender_onboarding_documents SET current_version=false
          WHERE organization_id=$1 AND kind=$2 AND current_version`, [row.organization_id, kind]);
        return documents(db, row.organization_id);
      });
    },
    async download(session, id, docId) {
      if (!uuid.test(docId)) throw missing();
      const row = await get(pool, id);
      const admin = session.role === 'PLATFORM_ADMIN';
      if (!admin) owner(row, session);
      const document = await first(pool, `SELECT name,mime,content FROM fintrust.lender_onboarding_documents d
        WHERE d.id=$1 AND d.organization_id=$2 AND (
          (NOT $3 AND d.current_version) OR EXISTS (
            SELECT 1 FROM fintrust.lender_onboarding_submissions s
            WHERE s.organization_id=d.organization_id
              AND s.snapshot->'documents' @> jsonb_build_array(jsonb_build_object('id',d.id))
          )
        )`, [docId, id, admin]);
      if (!document) throw missing();
      return document;
    },
    async submit(session, input) {
      try {
        const result = await inTransaction(pool, async (db) => {
          const row = await get(db, session.organizationId, true);
          owner(row, session);
          if (row.status === 'PENDING_VERIFICATION' && input.version === row.submission_version - 1) return row;
          editable(row, session);
          if (input.version !== row.submission_version) throw locked();
          if (input.confirmAccuracy !== true || input.acceptVerification !== true) {
            throw validation('Xác nhận thông tin và đồng ý quy trình xác minh.');
          }
          const { profile, representative } = row;
          validateDetails(profile, representative);
          const docs = await documents(db, row.organization_id);
          const required = documentKinds.filter(kind => kind !== 'AUTHORIZATION' || representative.requiresAuthorization);
          if (required.some(kind => !docs.some(doc => doc.kind === kind))) {
            throw validation('Tải đủ giấy phép, đăng ký doanh nghiệp, giấy tờ định danh và giấy ủy quyền nếu áp dụng.');
          }
          const version = row.submission_version + 1;
          const registrationNumber = profile.registrationNumber.replace(/[.\- /]/g, '').toUpperCase();
          await db.query('SELECT pg_advisory_xact_lock(hashtextextended(lower(btrim($1)),1))', [profile.name]);
          const duplicate = await first(db, `SELECT 1 FROM fintrust.organizations
            WHERE id<>$1 AND lower(btrim(name))=lower(btrim($2)) AND status <> 'CLOSED' LIMIT 1`,
          [row.organization_id, profile.name]);
          if (duplicate) throw new AuthApiError(409, 'CONFLICT', 'Tên tổ chức đã tồn tại.');
          await db.query(`UPDATE fintrust.organizations SET name=$2,kind=$3,status='PENDING_VERIFICATION' WHERE id=$1`,
          [row.organization_id, profile.name, profile.kind]);
          await db.query(`INSERT INTO fintrust.lender_onboarding_submissions(organization_id,version,snapshot)
            VALUES($1,$2,$3)`, [row.organization_id, version, { profile, representative, documents: docs,
            confirmations: { confirmAccuracy: true, acceptVerification: true } }]);
          await db.query(`UPDATE fintrust.lender_onboarding SET submitted_at=now(),submission_version=$2,
            registration_number=$3,revision_requested=false,decision_note=NULL WHERE organization_id=$1`,
          [row.organization_id, version, registrationNumber]);
          const submitted = await record(db, row, session, 'SUBMITTED');
          await enqueue(db, row.email, onboardingMailTitles.received,
            organizationMailPayload(row.organization_id, profile, submitted.created_at));
          const admins = await db.query("SELECT email FROM fintrust.users WHERE kind='PLATFORM_ADMIN' AND status='ACTIVE' AND fixture_key IS NULL");
          for (const admin of admins.rows) {
            await enqueue(db, admin.email, 'Hồ sơ tổ chức chờ xác minh', `Hồ sơ ${row.organization_id} đã được gửi. Mở cổng Admin để xác minh.`);
          }
          return get(db, row.organization_id);
        });
        return details(result, false);
      } catch (error) {
        if (error.code === '23505') throw new AuthApiError(409, 'CONFLICT', 'Mã số doanh nghiệp đã được đăng ký.');
        throw error;
      }
    },
    async list(session) {
      if (session.role !== 'PLATFORM_ADMIN') throw forbidden();
      const { rows } = await pool.query(`SELECT b.*,o.status,o.name,u.email,u.email_verified_at
        FROM fintrust.lender_onboarding b JOIN fintrust.organizations o ON o.id=b.organization_id
        JOIN fintrust.users u ON u.id=b.owner_id
        WHERE b.submission_version>0 ORDER BY b.submitted_at DESC`);
      return rows.map(summary);
    },
    async adminDetail(session, id) {
      if (session.role !== 'PLATFORM_ADMIN') throw forbidden();
      const row = await get(pool, id);
      if (!row.submission_version) throw missing();
      return details(row, true);
    },
    async decide(session, id, input) {
      if (session.role !== 'PLATFORM_ADMIN') throw forbidden();
      const decision = Object.hasOwn(decisions, input.action) ? decisions[input.action] : null;
      const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
      if (!decision || !reason || reason.length > 1000) throw validation('Chọn quyết định và nhập lý do từ 1 đến 1000 ký tự.');
      if (!Number.isInteger(input.version)) throw validation('Thiếu phiên bản hồ sơ cần xử lý.');
      const result = await inTransaction(pool, async (db) => {
        const row = await get(db, id, true);
        if (row.status !== 'PENDING_VERIFICATION' || row.submission_version !== input.version || !row.email_verified_at) throw locked();
        await db.query('UPDATE fintrust.organizations SET status=$2 WHERE id=$1', [id, decision.status]);
        await db.query(`UPDATE fintrust.lender_onboarding SET decision_note=$2,revision_requested=$3
          WHERE organization_id=$1`, [id, reason, input.action === 'REQUEST_REVISION']);
        const review = await record(db, row, session, input.action, reason);
        let message = `${decision.subject}. Đăng nhập FinTrust để xem chi tiết.`;
        if (input.action === 'APPROVE') {
          const submission = await first(db, `SELECT snapshot->'profile' AS profile FROM fintrust.lender_onboarding_submissions
            WHERE organization_id=$1 AND version=$2`, [row.organization_id, row.submission_version]);
          message = organizationMailPayload(row.organization_id, submission?.profile ?? row.profile, review.created_at);
        }
        await enqueue(db, row.email, decision.subject, message);
        return get(db, id);
      });
      return summary(result);
    },
    async deliverMail() {
      if (!mail) return;
      await inTransaction(pool, async (db) => {
        const next = await first(db, `SELECT id,recipient,subject,message FROM fintrust.lender_onboarding_mail
          WHERE sent_at IS NULL AND retry_at<=now() ORDER BY retry_at FOR UPDATE SKIP LOCKED LIMIT 1`);
        if (!next) return;
        try {
          await mail.send({ id: next.id, to: next.recipient, ...formatOnboardingEmail(next.subject, next.message) });
        } catch {
          await db.query("UPDATE fintrust.lender_onboarding_mail SET retry_at=now()+interval '5 minutes' WHERE id=$1", [next.id]);
          return;
        }
        await db.query('UPDATE fintrust.lender_onboarding_mail SET sent_at=now() WHERE id=$1', [next.id]);
      });
    },
  };
}
