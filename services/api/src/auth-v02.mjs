import { createHash } from 'node:crypto';

export class AuthApiError extends Error {
  constructor(status, code, message, fieldErrors) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const fail = (status, code, message, fields) => { throw new AuthApiError(status, code, message, fields); };
export const normalizeEmail = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const tokenDigest = (token) => createHash('sha256').update(token, 'utf8').digest();
const bearer = (req) => {
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  return match?.[1] || null;
};

export function isEmail(email) {
  return email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email);
}

function validateCredentials(email, password, gmailOnly = true) {
  if (!(gmailOnly ? /^[a-z0-9._%+-]+@gmail\.com$/.test(email) : isEmail(email))) {
    fail(422, 'VALIDATION', gmailOnly ? 'Dùng địa chỉ Gmail hợp lệ.' : 'Dùng địa chỉ email hợp lệ.');
  }
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    fail(422, 'VALIDATION', 'Mật khẩu FinTrust phải dài từ 12 đến 128 ký tự.', { password: 'Mật khẩu cần từ 12 đến 128 ký tự.' });
  }
}

function validateRegistration(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail(422, 'VALIDATION', 'Request đăng ký phải là object.');
  }
  const allowed = input.kind === 'LENDER'
    ? ['kind', 'credentials', 'displayName', 'organizationName', 'organizationKind']
    : ['kind', 'credentials', 'displayName'];
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    fail(422, 'VALIDATION', 'Request đăng ký có trường không được hỗ trợ.');
  }
  const credentials = input.credentials;
  if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)
      || Object.keys(credentials).some((key) => !['email', 'password'].includes(key))) {
    fail(422, 'VALIDATION', 'credentials chỉ nhận email và password.');
  }
  const email = normalizeEmail(credentials?.email);
  validateCredentials(email, credentials?.password);
  if (!['BORROWER', 'LENDER'].includes(input.kind)) {
    fail(422, 'VALIDATION', 'kind phải là BORROWER hoặc LENDER.', { kind: 'Không thể tự đăng ký vai trò quản trị.' });
  }
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  if (displayName.length < 2 || displayName.length > 100) {
    fail(422, 'VALIDATION', 'Tên hiển thị phải dài từ 2 đến 100 ký tự.', { displayName: 'Tên hiển thị không hợp lệ.' });
  }
  if (input.kind === 'LENDER') {
    const name = typeof input.organizationName === 'string' ? input.organizationName.trim() : '';
    if (name.length < 2 || name.length > 120) {
      fail(422, 'VALIDATION', 'Tên tổ chức phải dài từ 2 đến 120 ký tự.', { organizationName: 'Tên tổ chức không hợp lệ.' });
    }
    if (!['BANK', 'FINANCE_COMPANY'].includes(input.organizationKind)) {
      fail(422, 'VALIDATION', 'organizationKind không hợp lệ.', { organizationKind: 'Chọn BANK hoặc FINANCE_COMPANY.' });
    }
  }
  return { email, password: credentials.password, kind: input.kind, displayName,
    organizationName: input.kind === 'LENDER' ? input.organizationName.trim() : null,
    organizationKind: input.kind === 'LENDER' ? input.organizationKind : null };
}

function isDuplicateAuthUser(error) {
  return error?.status === 409 || ['user_already_exists', 'email_exists'].includes(error?.providerCode)
    || /already registered|already exists/i.test(error?.message || '');
}

function mapProviderError(error, operation) {
  if (error instanceof AuthApiError) return error;
  if (error?.status === 400 && operation === 'login') {
    return new AuthApiError(401, 'UNAUTHENTICATED', 'Email hoặc mật khẩu FinTrust không đúng.');
  }
  if (error?.status === 401 || error?.status === 403) {
    return new AuthApiError(401, 'UNAUTHENTICATED', 'Phiên Supabase Auth không hợp lệ hoặc đã hết hạn.');
  }
  if (error?.status === 429) return new AuthApiError(429, 'RATE_LIMITED', 'Thử lại sau ít phút.');
  return new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Dịch vụ Auth tạm thời chưa sẵn sàng.');
}

export class SupabaseAuthClient {
  constructor({ url, publishableKey, fetchImpl = fetch }) {
    this.baseUrl = url.replace(/\/$/, '');
    this.publishableKey = publishableKey;
    this.fetchImpl = fetchImpl;
  }

  async request(path, { method = 'GET', body, accessToken, timeoutMs = 8000 } = {}) {
    let response;
    try {
      response = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: {
          apikey: this.publishableKey,
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Không kết nối được Supabase Auth.');
    }
    let payload = {};
    try { payload = await response.json(); } catch { /* handled as a generic provider error */ }
    if (!response.ok) {
      const error = new Error(payload.msg || payload.message || payload.error_description || 'Supabase Auth request failed');
      error.status = response.status;
      error.providerCode = payload.code || payload.error_code || payload.error;
      throw error;
    }
    return payload;
  }

  async settings() { return this.request('/auth/v1/settings'); }
  async signUp(email, password, displayName) {
    return this.request('/auth/v1/signup', { method: 'POST', body: { email, password, data: { display_name: displayName } } });
  }
  async signIn(email, password) {
    return this.request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  }
  async getUser(accessToken) {
    const options = { accessToken, timeoutMs: 5000 };
    try {
      return await this.request('/auth/v1/user', options);
    } catch (error) {
      if (!(error instanceof AuthApiError) || error.code !== 'TEMPORARILY_UNAVAILABLE') throw error;
      // Retry only the read-only session check after a transport failure.
      return this.request('/auth/v1/user', options);
    }
  }
  async signOut(accessToken) {
    return this.request('/auth/v1/logout?scope=local', { method: 'POST', accessToken });
  }
}

function sessionDto(row) {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    role: row.role,
    organizationId: row.organization_id,
    emailVerified: Boolean(row.email_verified_at),
    ...(row.lender_onboarding_required ? { lenderOnboardingRequired: row.organization_status !== 'ACTIVE' } : {})
  };
}

function expiresAtFor(authResponse) {
  if (authResponse.expires_at) return new Date(Number(authResponse.expires_at) * 1000);
  if (authResponse.expires_in) return new Date(Date.now() + Number(authResponse.expires_in) * 1000);
  throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Supabase Auth không trả thời hạn phiên hợp lệ.');
}

async function findIdentity(db, authSubject) {
  const result = await db.query(`
    SELECT u.id AS user_id,u.display_name,u.kind,u.email_verified_at,u.lender_onboarding_required,
           m.role,m.organization_id,o.status AS organization_status
      FROM fintrust.users u
      LEFT JOIN fintrust.borrowers b ON b.user_id=u.id
      LEFT JOIN fintrust.members m ON m.user_id=u.id AND m.status='ACTIVE'
      LEFT JOIN fintrust.organizations o ON o.id=m.organization_id
     WHERE u.auth_subject=$1 AND u.status='ACTIVE'
     ORDER BY m.organization_id NULLS FIRST
  `, [authSubject]);
  if (result.rowCount === 0) {
    fail(403, 'FORBIDDEN', 'Tài khoản Auth chưa được liên kết với hồ sơ FinTrust đang hoạt động.');
  }
  const kinds = new Set(result.rows.map((row) => row.kind));
  if (kinds.size !== 1) fail(503, 'TEMPORARILY_UNAVAILABLE', 'Danh tính FinTrust có membership không nhất quán.');
  const kind = result.rows[0].kind;
  if (kind === 'BORROWER') {
    if (result.rows.length !== 1 || !result.rows[0].user_id) {
      fail(403, 'FORBIDDEN', 'Hồ sơ người vay chưa sẵn sàng.');
    }
    const borrowerCheck = await db.query('SELECT 1 FROM fintrust.borrowers WHERE user_id=$1', [result.rows[0].user_id]);
    if (!borrowerCheck.rowCount) fail(403, 'FORBIDDEN', 'Hồ sơ người vay chưa được khởi tạo.');
    return { ...result.rows[0], role: 'BORROWER', organization_id: null };
  }
  if (kind === 'PLATFORM_ADMIN') {
    if (result.rows.length !== 1) fail(503, 'TEMPORARILY_UNAVAILABLE', 'Danh tính Admin có membership ngoài dự kiến.');
    return { ...result.rows[0], role: 'PLATFORM_ADMIN', organization_id: null };
  }
  if (kind !== 'LENDER') fail(403, 'FORBIDDEN', 'Loại tài khoản không được hỗ trợ.');
  const activeMembers = result.rows.filter((row) => row.role && row.organization_id);
  if (activeMembers.length !== 1) {
    fail(403, 'FORBIDDEN', 'Tài khoản Lender phải có đúng một tổ chức đang hoạt động trong phiên.');
  }
  return activeMembers[0];
}

export function createAuthService({ db, auth }) {
  async function register(rawInput, { lenderOnboarding = false } = {}) {
    let input;
    if (lenderOnboarding) {
      const email = normalizeEmail(rawInput.email);
      const password = rawInput.password;
      validateCredentials(email, password, false);
      if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^\w\s]/.test(password)) {
        fail(422, 'VALIDATION', 'Mật khẩu cần chữ hoa, chữ thường, số và ký tự đặc biệt.');
      }
      if (password !== rawInput.confirmPassword || rawInput.acceptedTerms !== true) {
        fail(422, 'VALIDATION', 'Kiểm tra xác nhận mật khẩu và đồng ý điều khoản.');
      }
      input = { email, password, kind: 'LENDER', displayName: 'Chủ tổ chức',
        organizationName: 'Tổ chức chưa hoàn thiện', organizationKind: 'BANK' };
    } else {
      input = validateRegistration(rawInput);
    }
    let authResult;
    let recovered = false;
    try {
      authResult = await auth.signUp(input.email, input.password, input.displayName);
      if (authResult.user?.identities && authResult.user.identities.length === 0) {
        recovered = true;
      }
    } catch (error) {
      if (!isDuplicateAuthUser(error)) throw mapProviderError(error, 'register');
      recovered = true;
    }
    if (recovered) {
      try {
        authResult = await auth.signIn(input.email, input.password);
      } catch (error) {
        if (error?.status === 400 || error?.status === 401) {
          fail(409, 'CONFLICT', 'Email này đã được đăng ký.');
        }
        throw mapProviderError(error, 'login');
      }
    }
    const authUser = authResult?.user;
    const subject = authUser?.id;
    if (!subject || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subject)) {
      throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Supabase Auth không trả Auth subject hợp lệ.');
    }
    if (!authResult.access_token) {
      // A hosted project with email confirmation enabled sends a confirmation
      // message and cannot satisfy the v0.2 no-OTP demo contract.
      throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Auth đang yêu cầu xác nhận email. Bật auto-confirm cho project demo trước khi đăng ký.');
    }

    const client = await db.connect();
    let registration;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [input.email]);
      const duplicate = await client.query(
        'SELECT id,auth_subject FROM fintrust.users WHERE lower(email)=lower($1) OR auth_subject=$2',
        [input.email, subject]
      );
      if (duplicate.rowCount) fail(409, 'CONFLICT', 'Email này đã được liên kết với một hồ sơ FinTrust.');

      const inserted = await client.query(
        `INSERT INTO fintrust.users(auth_subject,email,display_name,kind,lender_onboarding_required)
         VALUES($1,$2,$3,$4,$5) RETURNING id`,
        [subject, input.email, input.displayName, input.kind, lenderOnboarding]
      );
      const userId = inserted.rows[0].id;
      let organization = null;
      let role = 'BORROWER';
      if (input.kind === 'BORROWER') {
        await client.query('INSERT INTO fintrust.borrowers(user_id) VALUES($1)', [userId]);
      } else {
        const organizationId = (await client.query(
          `INSERT INTO fintrust.organizations(code,name,kind,status)
           VALUES($1,$2,$3,'DRAFT') RETURNING id,status`,
          [`org-${subject}`, input.organizationName, input.organizationKind]
        )).rows[0];
        await client.query(
          `INSERT INTO fintrust.members(organization_id,user_id,role,status)
           VALUES($1,$2,'LENDER_OWNER','ACTIVE')`,
          [organizationId.id, userId]
        );
        organization = { id: organizationId.id, name: input.organizationName, status: organizationId.status };
        if (lenderOnboarding) {
          await client.query('INSERT INTO fintrust.lender_onboarding(organization_id,owner_id) VALUES($1,$2)',
            [organizationId.id, userId]);
        }
        role = 'LENDER_OWNER';
      }
      await client.query(
        `INSERT INTO fintrust.audit_events(actor_user_id,organization_id,action,target_id)
         VALUES($1,$2,$3,$1)`,
        [userId, organization?.id || null, input.kind === 'BORROWER' ? 'BORROWER_REGISTERED' : 'LENDER_OWNER_REGISTERED']
      );
      await client.query('COMMIT');
      registration = { userId, kind: input.kind, role, organization };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error instanceof AuthApiError) throw error;
      if (error.code === '23505') fail(409, 'CONFLICT', 'Email hoặc danh tính đã tồn tại trong FinTrust.');
      throw error;
    } finally {
      client.release();
    }
    try { await auth.signOut(authResult.access_token); } catch { /* no token is returned by register */ }
    return registration;
  }

  async function login(rawInput) {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)
        || Object.keys(rawInput).some((key) => !['email', 'password'].includes(key))) {
      fail(422, 'VALIDATION', 'Request đăng nhập chỉ nhận email và password.');
    }
    const email = normalizeEmail(rawInput.email);
    validateCredentials(email, rawInput.password, false);
    let authResult;
    try { authResult = await auth.signIn(email, rawInput.password); }
    catch (error) { throw mapProviderError(error, 'login'); }
    if (!authResult?.access_token || !authResult.user?.id) {
      throw new AuthApiError(503, 'TEMPORARILY_UNAVAILABLE', 'Supabase Auth không trả phiên hợp lệ.');
    }
    const expiresAt = expiresAtFor(authResult);
    let identity;
    try {
      identity = await findIdentity(db, authResult.user.id);
    } catch (error) {
      try { await auth.signOut(authResult.access_token); } catch { /* rejected login has no FinTrust session */ }
      throw error;
    }
    await db.query(
      `INSERT INTO fintrust.auth_sessions(token_digest,user_id,expires_at)
       VALUES($1,$2,$3)`,
      [tokenDigest(authResult.access_token), identity.user_id, expiresAt]
    );
    return { token: authResult.access_token, expiresAt: expiresAt.toISOString(), session: sessionDto(identity) };
  }

  async function current(req) {
    const accessToken = bearer(req);
    if (!accessToken) fail(401, 'UNAUTHENTICATED', 'Thiếu Bearer token.');
    let authUser;
    try { authUser = await auth.getUser(accessToken); }
    catch (error) { throw mapProviderError(error, 'getUser'); }
    if (!authUser?.id) fail(401, 'UNAUTHENTICATED', 'Phiên Supabase Auth không hợp lệ.');
    const result = await db.query(
      `SELECT u.id AS user_id,u.display_name,u.kind,u.email_verified_at,
              m.role,m.organization_id,o.status AS organization_status
         FROM fintrust.auth_sessions s
         JOIN fintrust.users u ON u.id=s.user_id AND u.auth_subject=$2 AND u.status='ACTIVE'
         LEFT JOIN fintrust.borrowers b ON b.user_id=u.id
         LEFT JOIN fintrust.members m ON m.user_id=u.id AND m.status='ACTIVE'
         LEFT JOIN fintrust.organizations o ON o.id=m.organization_id
        WHERE s.token_digest=$1 AND s.expires_at>clock_timestamp() AND s.revoked_at IS NULL
        ORDER BY m.organization_id NULLS FIRST`,
      [tokenDigest(accessToken), authUser.id]
    );
    if (!result.rowCount) fail(401, 'UNAUTHENTICATED', 'Phiên FinTrust đã đăng xuất, hết hạn hoặc bị thu hồi.');
    const identity = await findIdentity(db, authUser.id);
    const session = sessionDto(identity);
    if (session.lenderOnboardingRequired) {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path !== '/api/v2/auth/session' && path !== '/api/v2/lender/onboarding' && !path.startsWith('/api/v2/lender/onboarding/')) {
        fail(403, 'FORBIDDEN', 'Tổ chức cần được FinTrust xác minh trước khi sử dụng nghiệp vụ cho vay.');
      }
    }
    return session;
  }

  async function logout(req) {
    const accessToken = bearer(req);
    if (!accessToken) fail(401, 'UNAUTHENTICATED', 'Thiếu Bearer token.');
    const result = await db.query(
      `UPDATE fintrust.auth_sessions SET revoked_at=coalesce(revoked_at,clock_timestamp())
        WHERE token_digest=$1 AND revoked_at IS NULL RETURNING user_id`,
      [tokenDigest(accessToken)]
    );
    if (!result.rowCount) fail(401, 'UNAUTHENTICATED', 'Phiên FinTrust đã đăng xuất hoặc không tồn tại.');
    try { await auth.signOut(accessToken); } catch { /* local revocation is authoritative for this API */ }
    return null;
  }

  return { register, login, current, logout };
}
