import http from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.FINTRUST_DATA_DIR || path.join(API_ROOT, '.runtime');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'state.json');
const PORT = Number(process.env.PORT || 4010);
const PREFIX = '/api/v1';
const nowIso = () => new Date().toISOString();
const plusDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
const clone = (value) => structuredClone(value);

class ApiError extends Error {
  constructor(code, message, fieldErrors) {
    super(message);
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}
const fail = (code, message, fieldErrors) => { throw new ApiError(code, message, fieldErrors); };
const ensure = (condition, code, message, fieldErrors) => { if (!condition) fail(code, message, fieldErrors); };
const statusFor = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, STORAGE_ERROR: 500, NOT_IMPLEMENTED: 501 };
const ok = (data) => ({ ok: true, data });
const slugId = (prefix) => prefix + '-' + randomUUID().slice(0, 8);

const makeTerms = (minAmountVnd, maxAmountVnd, annualRateBps, minTermMonths, maxTermMonths, minFts = null, conditions = ['Dữ liệu mô phỏng, không phải cam kết cấp vốn.']) => ({
  minAmountVnd, maxAmountVnd, annualRateBps, minTermMonths, maxTermMonths, minFts,
  repaymentMethod: 'AMORTIZED_FIXED', conditions
});

function seedState() {
  const now = nowIso();
  const users = [
    { id: 'user-hd-owner', displayName: 'Nguyễn Hải Đăng', email: 'owner@haidang.example.invalid', kind: 'LENDER' },
    { id: 'user-hd-manager', displayName: 'Trần Minh Châu', email: 'manager@haidang.example.invalid', kind: 'LENDER' },
    { id: 'user-hd-staff', displayName: 'Lê Quốc Bảo', email: 'staff@haidang.example.invalid', kind: 'LENDER' },
    { id: 'user-ma-owner', displayName: 'Phạm Mộc Ánh', email: 'owner@mocanh.example.invalid', kind: 'LENDER' },
    { id: 'user-vs-owner', displayName: 'Vũ Vườn Sáng', email: 'owner@vuonsang.example.invalid', kind: 'LENDER' },
    { id: 'user-bm-owner', displayName: 'Đặng Bến Mây', email: 'owner@benmay.example.invalid', kind: 'LENDER' },
    { id: 'user-admin', displayName: 'FinTrust Platform Admin', email: 'admin@fintrust.example.invalid', kind: 'PLATFORM_ADMIN' },
    { id: 'user-borrower-1', displayName: 'Minh Anh Demo', email: 'minhanh@borrower.example.invalid', kind: 'BORROWER' },
    { id: 'user-borrower-2', displayName: 'Khánh Linh Demo', email: 'khanhlinh@borrower.example.invalid', kind: 'BORROWER' }
  ];
  const organizations = [
    { id: 'org-hai-dang', name: 'Hải Đăng Demo', kind: 'BANK', summary: 'Ngân hàng minh họa cho kịch bản demo FinTrust.', verificationRef: 'ORG-SIM-HD-001', status: 'ACTIVE' },
    { id: 'org-moc-anh', name: 'Mộc Ánh Demo', kind: 'FINANCE_COMPANY', summary: 'Công ty tài chính minh họa, dùng để thử cách ly tổ chức.', verificationRef: 'ORG-SIM-MA-002', status: 'ACTIVE' },
    { id: 'org-ben-may', name: 'Bến Mây Demo', kind: 'BANK', summary: 'Tổ chức đang chờ xác minh.', verificationRef: 'ORG-SIM-BM-003', status: 'PENDING_VERIFICATION' },
    { id: 'org-doi-gio', name: 'Đồi Gió Demo', kind: 'FINANCE_COMPANY', summary: 'Tổ chức đang tạm khóa trong bộ dữ liệu mô phỏng.', verificationRef: 'ORG-SIM-DG-004', status: 'SUSPENDED' },
    { id: 'org-vuon-sang', name: 'Vườn Sáng Demo', kind: 'FINANCE_COMPANY', summary: 'Tổ chức demo mới, sẵn sàng gửi hồ sơ xác minh.', verificationRef: 'ORG-SIM-VS-005', status: 'DRAFT' }
  ];
  const memberships = [
    { orgId: 'org-hai-dang', userId: 'user-hd-owner', role: 'LENDER_OWNER', status: 'ACTIVE' },
    { orgId: 'org-hai-dang', userId: 'user-hd-manager', role: 'LENDER_MANAGER', status: 'ACTIVE' },
    { orgId: 'org-hai-dang', userId: 'user-hd-staff', role: 'LENDER_STAFF', status: 'ACTIVE' },
    { orgId: 'org-moc-anh', userId: 'user-ma-owner', role: 'LENDER_OWNER', status: 'ACTIVE' },
    { orgId: 'org-vuon-sang', userId: 'user-vs-owner', role: 'LENDER_OWNER', status: 'ACTIVE' },
    { orgId: 'org-ben-may', userId: 'user-bm-owner', role: 'LENDER_OWNER', status: 'ACTIVE' }
  ];
  const packageSeed = (id, orgId, name, description, terms, status, publishedAt, expiresAt = null, createdBy = 'user-hd-owner') => ({
    id, orgId, name, description, terms, status, publishedAt, expiresAt, createdBy, createdAt: now, updatedAt: now
  });
  const packages = [
    packageSeed('pkg-hd-flex', 'org-hai-dang', 'Hải Đăng Linh Hoạt', 'Khoản vay minh họa cho nhu cầu vốn cá nhân.', makeTerms(5000000, 100000000, 1200, 6, 36, 500), 'OPEN', now),
    packageSeed('pkg-hd-quick', 'org-hai-dang', 'Hải Đăng Nhanh', 'Gói demo thời hạn ngắn với điều khoản rõ ràng.', makeTerms(3000000, 30000000, 950, 3, 18, 450), 'OPEN', now),
    packageSeed('pkg-ma-family', 'org-moc-anh', 'Mộc Ánh Gia Đình', 'Sản phẩm vay mô phỏng dành cho hộ gia đình.', makeTerms(10000000, 150000000, 1450, 12, 48, null), 'OPEN', now, null, 'user-ma-owner'),
    packageSeed('pkg-hd-draft', 'org-hai-dang', 'Hải Đăng Dự Thảo', 'Gói nháp nội bộ.', makeTerms(5000000, 50000000, 1100, 6, 24), 'DRAFT', null),
    packageSeed('pkg-hd-paused', 'org-hai-dang', 'Hải Đăng Tạm Dừng', 'Gói demo đang tạm dừng.', makeTerms(5000000, 50000000, 1300, 6, 24), 'PAUSED', now),
    packageSeed('pkg-hd-expired', 'org-hai-dang', 'Hải Đăng Đã Hết Hạn', 'Gói demo đã qua ngày hết hạn.', makeTerms(5000000, 50000000, 1400, 6, 24), 'OPEN', now, plusDays(-1)),
    packageSeed('pkg-dg-hidden', 'org-doi-gio', 'Đồi Gió Nội Bộ', 'Gói thuộc tổ chức đang khóa.', makeTerms(1000000, 25000000, 1500, 3, 12), 'OPEN', now),
    packageSeed('pkg-hd-closed', 'org-hai-dang', 'Hải Đăng Đã Đóng', 'Gói demo đã đóng.', makeTerms(5000000, 50000000, 1600, 6, 24), 'CLOSED', now)
  ];
  const applications = [
    { id: 'app-demo-001', orgId: 'org-hai-dang', packageId: 'pkg-hd-flex', borrowerUserId: 'user-borrower-1', borrowerLabel: 'Minh Anh Demo', requestedAmountVnd: 12000000, termMonths: 12, termsSnapshot: clone(packages[0].terms), assigneeUserId: 'user-hd-staff', status: 'ASSESSING', workProgress: 'IN_PROGRESS', submittedAt: now },
    { id: 'app-demo-002', orgId: 'org-hai-dang', packageId: 'pkg-hd-quick', borrowerUserId: 'user-borrower-2', borrowerLabel: 'Khánh Linh Demo', requestedAmountVnd: 9000000, termMonths: 12, termsSnapshot: clone(packages[1].terms), assigneeUserId: null, status: 'DECISION_PENDING', workProgress: 'NEEDS_MANAGER', submittedAt: now },
    { id: 'app-demo-003', orgId: 'org-hai-dang', packageId: 'pkg-hd-flex', borrowerUserId: 'user-borrower-2', borrowerLabel: 'Khánh Linh Demo', requestedAmountVnd: 16000000, termMonths: 18, termsSnapshot: clone(packages[0].terms), assigneeUserId: null, status: 'REJECTED', workProgress: 'NEW', submittedAt: now },
    { id: 'app-demo-004', orgId: 'org-moc-anh', packageId: 'pkg-ma-family', borrowerUserId: 'user-borrower-1', borrowerLabel: 'Minh Anh Demo', requestedAmountVnd: 20000000, termMonths: 24, termsSnapshot: clone(packages[2].terms), assigneeUserId: null, status: 'SUBMITTED', workProgress: 'NEW', submittedAt: now }
  ];
  const assessments = [
    { id: 'assessment-001', applicationId: 'app-demo-001', fts: 720, checks: [{ label: 'Lịch sử thanh toán mô phỏng', outcome: 'PASS', detail: 'Không ghi nhận khoản quá hạn trong dữ liệu demo.' }, { label: 'Thông tin hồ sơ', outcome: 'UNKNOWN', detail: 'Cần kiểm tra thủ công trong kịch bản demo.' }], mockInsight: 'Hồ sơ mô phỏng có một số tiêu chí đạt; cần nhân viên xem xét.', recordedAt: now },
    { id: 'assessment-002', applicationId: 'app-demo-002', fts: 430, checks: [{ label: 'Khả năng trả nợ mô phỏng', outcome: 'FAIL', detail: 'Chỉ là kết quả giả lập, không phải quyết định tín dụng.' }], mockInsight: 'Một số tiêu chí cần quản lý xem xét.', recordedAt: now },
    { id: 'assessment-003', applicationId: 'app-demo-003', fts: null, checks: [{ label: 'Dữ liệu đánh giá', outcome: 'UNKNOWN', detail: 'Chưa có dữ liệu đánh giá.' }], mockInsight: 'Chưa có kết quả mô phỏng.', recordedAt: now }
  ];
  const transactions = [
    { id: 'tx-demo-001', orgId: 'org-hai-dang', applicationId: 'app-demo-001', reference: 'SIM-TRANSFER-001', status: 'CONFIRMED', createdAt: now },
    { id: 'tx-demo-002', orgId: 'org-hai-dang', applicationId: 'app-demo-002', reference: 'SIM-TRANSFER-002', status: 'PENDING', createdAt: now },
    { id: 'tx-demo-003', orgId: 'org-moc-anh', applicationId: 'app-demo-004', reference: 'SIM-TRANSFER-003', status: 'FAILED', createdAt: now }
  ];
  const loans = [
    { id: 'loan-demo-001', applicationId: 'app-demo-001', orgId: 'org-hai-dang', principalVnd: 12000000, status: 'REPAYING' },
    { id: 'loan-demo-002', applicationId: 'app-demo-004', orgId: 'org-moc-anh', principalVnd: 20000000, status: 'SETTLED' }
  ];
  const repayments = [
    { id: 'repay-demo-001', loanId: 'loan-demo-001', dueAt: plusDays(3), amountVnd: 1066000, status: 'DUE' },
    { id: 'repay-demo-002', loanId: 'loan-demo-001', dueAt: plusDays(-27), amountVnd: 1066000, status: 'PAID' },
    { id: 'repay-demo-003', loanId: 'loan-demo-002', dueAt: plusDays(-60), amountVnd: 950000, status: 'PAID' }
  ];
  return {
    schemaVersion: 2,
    revision: 1,
    updatedAt: now,
    users,
    organizations,
    memberships,
    invitations: [],
    packages,
    applications,
    assessments,
    transactions,
    loans,
    repayments,
    notifications: [
      { id: 'notice-demo-001', userId: 'user-hd-owner', orgId: 'org-hai-dang', message: 'Có hồ sơ demo mới cần theo dõi.', createdAt: now },
      { id: 'notice-demo-002', userId: 'user-borrower-1', orgId: null, message: 'Hồ sơ demo của bạn đang được xử lý.', createdAt: now }
    ],
    auditLogs: [
      { id: 'audit-demo-001', orgId: 'org-hai-dang', actorId: 'user-admin', action: 'ORGANIZATION_APPROVED', targetId: 'org-hai-dang', createdAt: now },
      { id: 'audit-demo-002', orgId: 'org-hai-dang', actorId: 'user-hd-owner', action: 'PACKAGE_PUBLISHED', targetId: 'pkg-hd-flex', createdAt: now }
    ],
    sessions: {},
    idempotency: {},
    borrowerAssessments: {
      'user-borrower-1': { fts: 720, readinessStatus: 'READY', mockInsight: 'Hồ sơ demo có lịch sử thanh toán mô phỏng ổn định.', recordedAt: now },
      'user-borrower-2': { fts: null, readinessStatus: 'INSUFFICIENT_DATA', mockInsight: 'Chưa có đánh giá mô phỏng cho tài khoản này.', recordedAt: now }
    },
    authCredentials: {},
    borrowerProfiles: {
      'user-borrower-1': { userId: 'user-borrower-1', fullName: 'Minh Anh Demo', phone: '+84000000001', version: 1, updatedAt: now },
      'user-borrower-2': { userId: 'user-borrower-2', fullName: 'Khánh Linh Demo', phone: '+84000000002', version: 1, updatedAt: now }
    },
    identityVerifications: {
      'user-borrower-1': { status: 'VERIFIED', reference: 'ID-DEMO-001', verifiedAt: now },
      'user-borrower-2': { status: 'UNVERIFIED', reference: null, verifiedAt: null }
    },
    bankConsents: [
      { id: 'consent-demo-001', userId: 'user-borrower-1', purpose: 'LOAN_APPLICATION_ASSESSMENT', scope: ['ACCOUNT_BALANCE', 'TRANSACTION_HISTORY'], version: 'demo-v1', accepted: true, acceptedAt: now, recordedAt: now }
    ],
    demoBankAccounts: [
      { id: 'bank-account-demo-001', userId: 'user-borrower-1', institutionName: 'Ngân hàng Demo A', label: 'Tài khoản thanh toán •••• 1001', last4: '1001', status: 'ACTIVE', balanceVnd: 25000000 },
      { id: 'bank-account-demo-001-alt', userId: 'user-borrower-1', institutionName: 'Ngân hàng Demo A', label: 'Tài khoản thanh toán •••• 1002', last4: '1002', status: 'ACTIVE', balanceVnd: 5000000 },
      { id: 'bank-account-demo-002', userId: 'user-borrower-2', institutionName: 'Ngân hàng Demo B', label: 'Tài khoản thanh toán •••• 2002', last4: '2002', status: 'ACTIVE', balanceVnd: 8000000 }
    ],
    bankLinks: [
      { userId: 'user-borrower-1', accountId: 'bank-account-demo-001', consentId: 'consent-demo-001', status: 'LINKED', isPrimary: true, linkedAt: now }
    ],
    borrowerScoreComponents: {
      'user-borrower-1': { version: 'score-fixture-v1', cashflow: 760, debtObligations: 690, repaymentHistory: 740, dataCompleteness: 700, notes: ['Dữ liệu giao dịch và lịch sử đều là mô phỏng.'] },
      'user-borrower-2': { version: 'score-fixture-v1', cashflow: null, debtObligations: null, repaymentHistory: 430, dataCompleteness: 280, notes: ['Thiếu dữ liệu mô phỏng để tính điểm tổng.'] }
    },
    assessmentReports: [],
    adminDecisions: [],
    disbursements: [],
    ledgerEntries: []
  };
}

let state;
let writeTail = Promise.resolve();
async function writeSnapshot(next) {
  await mkdir(DATA_DIR, { recursive: true });
  next.revision = (state?.revision || 0) + 1;
  next.updatedAt = nowIso();
  const temp = SNAPSHOT_FILE + '.' + process.pid + '.tmp';
  await writeFile(temp, JSON.stringify(next, null, 2), 'utf8');
  await rename(temp, SNAPSHOT_FILE);
}
function transact(operation) {
  const run = writeTail.then(async () => {
    const next = clone(state);
    const result = operation(next);
    await writeSnapshot(next);
    state = next;
    return result;
  });
  writeTail = run.catch(() => {});
  return run;
}
async function initialize() {
  await mkdir(DATA_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await readFile(SNAPSHOT_FILE, 'utf8'));
    if (![1, 2].includes(parsed.schemaVersion) || !Array.isArray(parsed.users) || !Array.isArray(parsed.packages)) {
      throw new Error('Unsupported snapshot schema; refusing to replace existing demo data.');
    }
    state = parsed;
    const changed = migrateSnapshot(state);
    if (changed) await writeSnapshot(state);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = seedState();
    await writeSnapshot(state);
  }
}

function migrateSnapshot(snapshot) {
  let changed = false;
  function renameField(record, previous, current) {
    if (!record || !Object.hasOwn(record, previous)) return;
    if (!Object.hasOwn(record, current)) record[current] = record[previous];
    delete record[previous];
    changed = true;
  }
  for (const item of snapshot.packages) renameField(item.terms, 'minFhs', 'minFts');
  for (const name of ['borrowerAssessments', 'assessments', 'assessmentReports']) {
    for (const item of Object.values(snapshot[name] ?? {})) renameField(item, 'fhs', 'fts');
  }
  const defaults = {
    authCredentials: {}, borrowerProfiles: {}, identityVerifications: {}, bankConsents: [], demoBankAccounts: [],
    bankLinks: [], borrowerScoreComponents: {}, assessmentReports: [], adminDecisions: [], disbursements: [], ledgerEntries: []
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (snapshot[key] === undefined) { snapshot[key] = clone(value); changed = true; }
  }
  for (const user of snapshot.users.filter((item) => item.kind === 'BORROWER')) {
    if (!snapshot.borrowerProfiles[user.id]) {
      snapshot.borrowerProfiles[user.id] = { userId: user.id, fullName: user.displayName, phone: null, version: 1, updatedAt: nowIso() };
      changed = true;
    }
    if (!snapshot.identityVerifications[user.id]) {
      snapshot.identityVerifications[user.id] = { status: 'UNVERIFIED', reference: null, verifiedAt: null };
      changed = true;
    }
    if (!snapshot.borrowerScoreComponents[user.id]) {
      snapshot.borrowerScoreComponents[user.id] = { version: 'score-fixture-v1', cashflow: null, debtObligations: null, repaymentHistory: null, dataCompleteness: null, notes: ['Chưa có bộ dữ liệu điểm thành phần trong snapshot này.'] };
      changed = true;
    }
  }
  for (const [userId, assessment] of Object.entries(snapshot.borrowerAssessments || {})) {
    if (!assessment.readinessStatus) { assessment.readinessStatus = userId === 'user-borrower-1' ? 'READY' : 'INSUFFICIENT_DATA'; changed = true; }
  }
  if (snapshot.schemaVersion !== 2) { snapshot.schemaVersion = 2; changed = true; }
  return changed;
}

const byId = (items, id) => items.find((item) => item.id === id);
const sessionRoles = ['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF', 'PLATFORM_ADMIN', 'BORROWER'];
function bearerToken(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : null;
}
function currentSession(req, snapshot = state) {
  const token = bearerToken(req);
  const stored = token && snapshot.sessions[token];
  if (!stored) fail('UNAUTHENTICATED', 'Phiên demo đã hết hạn hoặc chưa được chọn.');
  const user = byId(snapshot.users, stored.userId);
  if (!user) fail('UNAUTHENTICATED', 'Tài khoản demo không còn hợp lệ.');
  if (user.kind === 'PLATFORM_ADMIN') return { token, userId: user.id, displayName: user.displayName, role: 'PLATFORM_ADMIN', orgId: null };
  if (user.kind === 'BORROWER') return { token, userId: user.id, displayName: user.displayName, role: 'BORROWER', orgId: null };
  const member = snapshot.memberships.find((item) => item.userId === user.id && item.orgId === stored.orgId && item.status === 'ACTIVE');
  if (!member) fail('UNAUTHENTICATED', 'Quyền thành viên của phiên demo đã bị thu hồi.');
  return { token, userId: user.id, displayName: user.displayName, role: member.role, orgId: member.orgId };
}
function requireLender(session, roles = ['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF']) {
  ensure(session && roles.includes(session.role), 'FORBIDDEN', 'Tài khoản demo không có quyền cho thao tác này.');
  ensure(session.orgId, 'FORBIDDEN', 'Phiên demo chưa được gắn với tổ chức.');
}
function requireAdmin(session) { ensure(session?.role === 'PLATFORM_ADMIN', 'FORBIDDEN', 'Chỉ Platform Admin được dùng thao tác này.'); }
function requireBorrower(session) { ensure(session?.role === 'BORROWER', 'FORBIDDEN', 'Chỉ tài khoản Borrower được dùng thao tác này.'); }
function userAccount(user, snapshot, orgId) {
  if (user.kind === 'PLATFORM_ADMIN') return { userId: user.id, displayName: user.displayName, role: 'PLATFORM_ADMIN', orgId: null, email: user.email, selectable: true };
  if (user.kind === 'BORROWER') return { userId: user.id, displayName: user.displayName, role: 'BORROWER', orgId: null, email: user.email, selectable: true };
  const memberships = snapshot.memberships.filter((item) => item.userId === user.id && item.status === 'ACTIVE');
  const member = memberships.find((item) => item.orgId === orgId) || memberships[0];
  if (!member) return null;
  const org = orgOf(snapshot, member.orgId);
  return { userId: user.id, displayName: user.displayName, role: member.role, orgId: member.orgId, email: user.email, selectable: true, orgName: org?.name, orgStatus: org?.status };
}
function selectAccount(snapshot, input) {
  const client = input.client;
  ensure(client === 'web' || client === 'ios', 'VALIDATION', 'client phải là web hoặc ios.', { client: 'Giá trị không hợp lệ.' });
  const user = byId(snapshot.users, input.userId);
  ensure(user, 'NOT_FOUND', 'Không tìm thấy tài khoản demo.');
  ensure(client === 'ios' ? user.kind === 'BORROWER' : user.kind !== 'BORROWER', 'FORBIDDEN', 'Tài khoản này không khả dụng cho client đã chọn.');
  const account = userAccount(user, snapshot, input.orgId);
  ensure(account, 'FORBIDDEN', 'Tài khoản không có membership đang hoạt động.');
  if (input.orgId) ensure(account.orgId === input.orgId, 'FORBIDDEN', 'Tài khoản không thuộc tổ chức đã chọn.');
  const token = randomBytes(32).toString('base64url');
  const session = { userId: account.userId, displayName: account.displayName, role: account.role, orgId: account.orgId };
  snapshot.sessions[token] = { userId: account.userId, orgId: account.orgId, client };
  return { token, session };
}
function passwordRecord(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}
function verifyPassword(password, credential) {
  if (typeof password !== 'string' || !credential?.salt || !credential?.hash) return false;
  const actual = scryptSync(password, credential.salt, 64);
  const expected = Buffer.from(credential.hash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function issueSession(snapshot, user, client, orgId = null) {
  const token = randomBytes(32).toString('base64url');
  snapshot.sessions[token] = { userId: user.id, orgId, client };
  const session = currentSession({ headers: { authorization: 'Bearer ' + token } }, snapshot);
  return { token, session: { userId: session.userId, displayName: session.displayName, role: session.role, orgId: session.orgId } };
}
function registerAccount(snapshot, input) {
  const email = normalizeEmail(input.email);
  ensure(/^[a-z0-9._%+-]+@example\.invalid$/.test(email), 'VALIDATION', 'Chỉ nhận email demo có miền example.invalid.', { email: 'Dùng địa chỉ email @example.invalid.' });
  ensure(typeof input.password === 'string' && input.password.length >= 8 && input.password.length <= 128, 'VALIDATION', 'Mật khẩu demo phải dài từ 8 đến 128 ký tự.', { password: 'Mật khẩu demo phải dài từ 8 đến 128 ký tự.' });
  ensure(['BORROWER', 'LENDER'].includes(input.kind), 'VALIDATION', 'kind phải là BORROWER hoặc LENDER.', { kind: 'Chọn BORROWER hoặc LENDER.' });
  ensure(!snapshot.users.some((user) => normalizeEmail(user.email) === email), 'CONFLICT', 'Email demo đã được đăng ký.');
  const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
  ensure(displayName.length >= 2 && displayName.length <= 100, 'VALIDATION', 'Tên hiển thị phải dài từ 2 đến 100 ký tự.', { displayName: 'Tên hiển thị không hợp lệ.' });
  const client = input.kind === 'BORROWER' ? 'ios' : 'web';
  const user = { id: slugId('user'), displayName, email, kind: input.kind };
  snapshot.users.push(user);
  snapshot.authCredentials[user.id] = passwordRecord(input.password);
  let organization = null;
  let orgId = null;
  if (input.kind === 'LENDER') {
    const name = typeof input.organizationName === 'string' ? input.organizationName.trim() : '';
    ensure(name.length >= 2 && name.length <= 120, 'VALIDATION', 'Tên tổ chức phải dài từ 2 đến 120 ký tự.', { organizationName: 'Tên tổ chức không hợp lệ.' });
    ensure(['BANK', 'FINANCE_COMPANY'].includes(input.organizationKind), 'VALIDATION', 'organizationKind không hợp lệ.', { organizationKind: 'Chọn BANK hoặc FINANCE_COMPANY.' });
    orgId = slugId('org');
    organization = { id: orgId, name, kind: input.organizationKind, summary: 'Tổ chức demo chờ FinTrust xác minh.', verificationRef: slugId('ORG-SIM'), status: 'DRAFT' };
    snapshot.organizations.push(organization);
    snapshot.memberships.push({ orgId, userId: user.id, role: 'LENDER_OWNER', status: 'ACTIVE' });
  } else {
    snapshot.borrowerProfiles[user.id] = { userId: user.id, fullName: displayName, phone: null, version: 1, updatedAt: nowIso() };
    snapshot.identityVerifications[user.id] = { status: 'UNVERIFIED', reference: null, verifiedAt: null };
    snapshot.demoBankAccounts.push({ id: slugId('bank-account'), userId: user.id, institutionName: 'Ngân hàng Demo', label: 'Tài khoản thanh toán demo', last4: '0000', status: 'ACTIVE', balanceVnd: 0 });
    snapshot.demoBankAccounts.push({ id: slugId('bank-account'), userId: user.id, institutionName: 'Ngân hàng Demo', label: 'Tài khoản thanh toán dự phòng demo', last4: '0001', status: 'ACTIVE', balanceVnd: 0 });
    snapshot.borrowerAssessments[user.id] = { fts: null, readinessStatus: 'INCOMPLETE', mockInsight: 'Chưa có dữ liệu đánh giá mô phỏng.', recordedAt: nowIso() };
    snapshot.borrowerScoreComponents[user.id] = { version: 'score-fixture-v1', cashflow: null, debtObligations: null, repaymentHistory: null, dataCompleteness: null, notes: ['Chưa có dữ liệu đánh giá mô phỏng.'] };
  }
  audit(snapshot, { userId: user.id }, orgId, 'ACCOUNT_REGISTERED', user.id);
  return { ...issueSession(snapshot, user, client, orgId), ...(organization ? { organization: clone(organization) } : {}) };
}
function loginAccount(snapshot, input) {
  const email = normalizeEmail(input.email);
  const user = snapshot.users.find((item) => normalizeEmail(item.email) === email);
  const credential = user && snapshot.authCredentials[user.id];
  ensure(user && verifyPassword(input.password, credential), 'UNAUTHENTICATED', 'Email hoặc mật khẩu demo không hợp lệ.');
  const client = input.client || (user.kind === 'BORROWER' ? 'ios' : 'web');
  ensure(client === 'ios' || client === 'web', 'VALIDATION', 'client phải là ios hoặc web.', { client: 'Chọn ios hoặc web.' });
  ensure(client === (user.kind === 'BORROWER' ? 'ios' : 'web'), 'FORBIDDEN', 'Loại tài khoản không khả dụng cho client đã chọn.');
  ensure(!input.orgId || user.kind === 'LENDER', 'FORBIDDEN', 'Tài khoản này không chọn tổ chức Lender.');
  const memberships = snapshot.memberships.filter((item) => item.userId === user.id && item.status === 'ACTIVE');
  const member = user.kind === 'LENDER' && memberships.find((item) => !input.orgId || item.orgId === input.orgId);
  ensure(user.kind !== 'LENDER' || member, input.orgId ? 'FORBIDDEN' : 'UNAUTHENTICATED', input.orgId ? 'Tài khoản không thuộc tổ chức đã chọn.' : 'Tài khoản không có membership đang hoạt động.');
  return issueSession(snapshot, user, client, member?.orgId || null);
}
function audit(snapshot, session, orgId, action, targetId) {
  snapshot.auditLogs.unshift({ id: slugId('audit'), orgId, actorId: session.userId, action, targetId, createdAt: nowIso() });
}
function orgOf(snapshot, orgId) { return byId(snapshot.organizations, orgId); }
function notify(snapshot, userId, orgId, message, kind, targetId) {
  snapshot.notifications.unshift({ id: slugId('notice'), userId, orgId, message, kind, targetId, createdAt: nowIso() });
}
function notificationsForSession(snapshot, session) {
  return snapshot.notifications
    .filter((item) => item.userId === session.userId && (item.orgId === null || (session.orgId && item.orgId === session.orgId)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))
    .map(clone);
}
function findBorrowerApplication(snapshot, session, applicationId) {
  const app = snapshot.applications.find((item) => item.id === applicationId && item.borrowerUserId === session.userId);
  ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong tài khoản hiện tại.');
  return app;
}
function assessmentReportFor(snapshot, applicationId) {
  return snapshot.assessmentReports.find((item) => item.applicationId === applicationId) || null;
}
function generateAssessmentReport(snapshot, application) {
  const assessment = snapshot.borrowerAssessments[application.borrowerUserId] || { fts: null, readinessStatus: 'INSUFFICIENT_DATA' };
  const components = snapshot.borrowerScoreComponents[application.borrowerUserId] || { version: 'score-fixture-v1', cashflow: null, debtObligations: null, repaymentHistory: null, dataCompleteness: null, notes: ['Thiếu fixture điểm thành phần.'] };
  const report = {
    id: slugId('report'), applicationId: application.id, version: 'demo-ai-v1', generatedBy: 'SIMULATED_AI',
    fts: assessment.fts, readinessStatus: assessment.readinessStatus || 'INSUFFICIENT_DATA', scoreFixtureVersion: components.version,
    components: clone(components), summary: assessment.fts === null
      ? 'Dữ liệu mô phỏng chưa đủ để đưa ra điểm tổng; cần thẩm định thủ công.'
      : 'Báo cáo phân tích giả lập đã tạo từ fixture phiên bản ' + components.version + '.',
    limitation: 'Báo cáo do bộ mô phỏng tất định tạo; không ra quyết định tín dụng.', generatedAt: nowIso()
  };
  snapshot.assessmentReports.unshift(report);
  application.analysisReportId = report.id;
  application.status = 'WAITING_FINTRUST_ADMIN';
  const activeMembers = snapshot.memberships.filter((member) => member.orgId === application.orgId && member.status === 'ACTIVE');
  notify(snapshot, 'user-admin', null, 'Báo cáo mô phỏng sẵn sàng cho Admin FinTrust.', 'ASSESSMENT_REPORT_READY', application.id);
  for (const member of activeMembers) notify(snapshot, member.userId, application.orgId, 'Báo cáo mô phỏng sẵn sàng cho hồ sơ ' + application.id + '.', 'ASSESSMENT_REPORT_READY', application.id);
  return report;
}
function requireDemoConsent(snapshot, userId, consentId) {
  const consent = snapshot.bankConsents
    .filter((item) => item.userId === userId && item.purpose === 'LOAN_APPLICATION_ASSESSMENT')
    .sort((a, b) => Date.parse(b.recordedAt || b.acceptedAt || 0) - Date.parse(a.recordedAt || a.acceptedAt || 0))[0];
  ensure(consent && consent.id === consentId && consent.accepted === true && consent.version === 'demo-v1', 'FORBIDDEN', 'Cần đồng ý chia sẻ dữ liệu demo hiện hành trước khi liên kết tài khoản.');
  return consent;
}
function borrowerReadiness(snapshot, userId) {
  const verification = snapshot.identityVerifications[userId];
  const consent = snapshot.bankConsents
    .filter((item) => item.userId === userId && item.purpose === 'LOAN_APPLICATION_ASSESSMENT')
    .sort((a, b) => Date.parse(b.recordedAt || b.acceptedAt || 0) - Date.parse(a.recordedAt || a.acceptedAt || 0))[0];
  const link = snapshot.bankLinks.find((item) => item.userId === userId && item.status === 'LINKED' && item.isPrimary);
  const account = link && snapshot.demoBankAccounts.find((item) => item.id === link.accountId && item.userId === userId && item.status === 'ACTIVE');
  const hasConsent = Boolean(consent && consent.accepted && consent.version === 'demo-v1' && link?.consentId === consent.id);
  return {
    identityVerified: verification?.status === 'VERIFIED',
    consentAccepted: hasConsent,
    linkedAccountId: account?.id || null,
    linkedAccountActive: Boolean(account),
    ready: verification?.status === 'VERIFIED' && hasConsent && Boolean(account)
  };
}
function requireApplicationReadiness(snapshot, userId) {
  const readiness = borrowerReadiness(snapshot, userId);
  if (readiness.identityVerified && readiness.consentAccepted && readiness.linkedAccountActive) return readiness;
  fail('CONFLICT', 'Cần xác minh danh tính, chấp nhận consent và liên kết tài khoản demo đang hoạt động trước khi nộp.', {
    identity: readiness.identityVerified ? 'VERIFIED' : (snapshot.identityVerifications[userId]?.status || 'UNVERIFIED'),
    consent: readiness.consentAccepted ? 'ACCEPTED' : 'REQUIRED',
    bankAccount: readiness.linkedAccountActive ? 'LINKED' : 'REQUIRED'
  });
}
function effectiveStatus(pkg, time = Date.now()) {
  if ((pkg.status === 'OPEN' || pkg.status === 'PAUSED') && pkg.expiresAt && time >= Date.parse(pkg.expiresAt)) return 'EXPIRED';
  return pkg.status;
}
function publicOrg(org) { return { id: org.id, name: org.name, kind: org.kind, summary: org.summary }; }
function publicPackage(snapshot, pkg) {
  const org = orgOf(snapshot, pkg.orgId);
  return { id: pkg.id, name: pkg.name, description: pkg.description, terms: clone(pkg.terms), publishedAt: pkg.publishedAt, expiresAt: pkg.expiresAt, organization: publicOrg(org) };
}
function isPublic(snapshot, pkg, time = Date.now()) {
  const org = orgOf(snapshot, pkg.orgId);
  return Boolean(org && org.status === 'ACTIVE' && pkg.status === 'OPEN' && pkg.publishedAt && Date.parse(pkg.publishedAt) <= time && (!pkg.expiresAt || time < Date.parse(pkg.expiresAt)));
}
function packageView(pkg) { return { ...clone(pkg), effectiveStatus: effectiveStatus(pkg) }; }
function requirePublicPackage(snapshot, id) {
  const pkg = byId(snapshot.packages, id);
  ensure(pkg && isPublic(snapshot, pkg), 'NOT_FOUND', 'Không tìm thấy gói vay công khai.');
  return pkg;
}
function normalizeText(text) {
  return String(text || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
}
function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLocaleLowerCase('en-US') : '';
}
function displayNameFromEmail(email) {
  const local = email.split('@')[0].replace(/[._+-]+/g, ' ').trim();
  const name = local.split(/\s+/).filter(Boolean).map((part) => part.charAt(0).toLocaleUpperCase('vi') + part.slice(1)).join(' ');
  return name ? name + ' Demo' : 'Nhân viên Demo';
}
function publicPackageList(snapshot, params) {
  const query = normalizeText(params.get('q') || '');
  const amount = params.has('amountVnd') ? Number(params.get('amountVnd')) : null;
  const rate = params.has('maxAnnualRateBps') ? Number(params.get('maxAnnualRateBps')) : null;
  const term = params.has('termMonths') ? Number(params.get('termMonths')) : null;
  let result = snapshot.packages.filter((pkg) => isPublic(snapshot, pkg));
  if (query) result = result.filter((pkg) => normalizeText(pkg.name + ' ' + pkg.description + ' ' + orgOf(snapshot, pkg.orgId).name).includes(query));
  if (amount !== null && Number.isFinite(amount)) result = result.filter((pkg) => pkg.terms.minAmountVnd <= amount && amount <= pkg.terms.maxAmountVnd);
  if (rate !== null && Number.isFinite(rate)) result = result.filter((pkg) => pkg.terms.annualRateBps <= rate);
  if (term !== null && Number.isFinite(term)) result = result.filter((pkg) => pkg.terms.minTermMonths <= term && term <= pkg.terms.maxTermMonths);
  if (params.has('orgId')) result = result.filter((pkg) => pkg.orgId === params.get('orgId'));
  const sort = params.get('sort') || 'NEWEST';
  if (!['NEWEST', 'RATE_ASC', 'AMOUNT_DESC'].includes(sort)) fail('VALIDATION', 'sort không hợp lệ.', { sort: 'Chọn NEWEST, RATE_ASC hoặc AMOUNT_DESC.' });
  result.sort((a, b) => {
    let compare = 0;
    if (sort === 'RATE_ASC') compare = a.terms.annualRateBps - b.terms.annualRateBps;
    if (sort === 'AMOUNT_DESC') compare = b.terms.maxAmountVnd - a.terms.maxAmountVnd;
    if (sort === 'NEWEST') compare = Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0);
    return compare || a.id.localeCompare(b.id);
  });
  return result.map((pkg) => publicPackage(snapshot, pkg));
}
function requireInt(value, name, min, max, fieldErrors) {
  ensure(Number.isInteger(value) && value >= min && value <= max, 'VALIDATION', 'Dữ liệu nhập chưa hợp lệ.', { ...fieldErrors, [name]: 'Giá trị phải là số nguyên từ ' + min + ' đến ' + max + '.' });
}
function estimate(terms, amountVnd, termMonths) {
  requireInt(amountVnd, 'amountVnd', terms.minAmountVnd, terms.maxAmountVnd, {});
  requireInt(termMonths, 'termMonths', terms.minTermMonths, terms.maxTermMonths, {});
  const monthlyRate = terms.annualRateBps / 10000 / 12;
  const monthlyExact = monthlyRate === 0 ? amountVnd / termMonths : amountVnd * monthlyRate / (1 - Math.pow(1 + monthlyRate, -termMonths));
  const totalPaidExact = monthlyExact * termMonths;
  return { monthlyVnd: Math.round(monthlyExact), totalInterestVnd: Math.round(totalPaidExact - amountVnd), totalPaidVnd: Math.round(totalPaidExact) };
}
function validateTerms(terms) {
  const errors = {};
  const ints = ['minAmountVnd', 'maxAmountVnd', 'annualRateBps', 'minTermMonths', 'maxTermMonths'];
  for (const key of ints) if (!Number.isInteger(terms?.[key])) errors[key] = 'Trường bắt buộc phải là số nguyên.';
  if (Number.isInteger(terms?.minAmountVnd) && (terms.minAmountVnd < 1 || terms.minAmountVnd > 10000000000)) errors.minAmountVnd = 'Số tiền phải từ 1 đến 10 tỷ VND.';
  if (Number.isInteger(terms?.maxAmountVnd) && (terms.maxAmountVnd < 1 || terms.maxAmountVnd > 10000000000)) errors.maxAmountVnd = 'Số tiền phải từ 1 đến 10 tỷ VND.';
  if (Number.isInteger(terms?.minAmountVnd) && Number.isInteger(terms?.maxAmountVnd) && terms.minAmountVnd > terms.maxAmountVnd) errors.minAmountVnd = 'Số tiền tối thiểu không được lớn hơn tối đa.';
  if (Number.isInteger(terms?.annualRateBps) && (terms.annualRateBps < 0 || terms.annualRateBps > 10000)) errors.annualRateBps = 'Lãi suất phải từ 0 đến 10.000 bps.';
  if (Number.isInteger(terms?.minTermMonths) && (terms.minTermMonths < 1 || terms.minTermMonths > 120)) errors.minTermMonths = 'Kỳ hạn phải từ 1 đến 120 tháng.';
  if (Number.isInteger(terms?.maxTermMonths) && (terms.maxTermMonths < 1 || terms.maxTermMonths > 120)) errors.maxTermMonths = 'Kỳ hạn phải từ 1 đến 120 tháng.';
  if (Number.isInteger(terms?.minTermMonths) && Number.isInteger(terms?.maxTermMonths) && terms.minTermMonths > terms.maxTermMonths) errors.minTermMonths = 'Kỳ hạn tối thiểu không được lớn hơn tối đa.';
  if (terms?.minFts !== null && terms?.minFts !== undefined && (!Number.isInteger(terms.minFts) || terms.minFts < 0 || terms.minFts > 1000)) errors.minFts = 'FTS phải là số nguyên từ 0 đến 1000 hoặc để trống.';
  if (terms?.repaymentMethod !== 'AMORTIZED_FIXED') errors.repaymentMethod = 'Phương thức chưa được hỗ trợ.';
  if (!Array.isArray(terms?.conditions) || terms.conditions.some((item) => typeof item !== 'string')) errors.conditions = 'Điều kiện phải là danh sách chuỗi.';
  ensure(Object.keys(errors).length === 0, 'VALIDATION', 'Điều khoản gói vay chưa hợp lệ.', errors);
  return clone(terms);
}
function validatePackageInput(input) {
  const errors = {};
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const description = typeof input?.description === 'string' ? input.description.trim() : '';
  if (!name) errors.name = 'Tên gói là bắt buộc.';
  if (name.length > 120) errors.name = 'Tên gói tối đa 120 ký tự.';
  if (description.length > 500) errors.description = 'Mô tả tối đa 500 ký tự.';
  if (input?.expiresAt !== null && input?.expiresAt !== undefined) {
    const timestamp = Date.parse(input.expiresAt);
    if (!Number.isFinite(timestamp) || timestamp <= Date.now()) errors.expiresAt = 'Ngày hết hạn phải hợp lệ và ở tương lai.';
  }
  ensure(Object.keys(errors).length === 0, 'VALIDATION', 'Thông tin gói vay chưa hợp lệ.', errors);
  return { name, description, terms: validateTerms(input.terms), expiresAt: input.expiresAt || null };
}
function findOrgPackage(snapshot, session, id) {
  const pkg = byId(snapshot.packages, id);
  ensure(pkg && pkg.orgId === session.orgId, 'NOT_FOUND', 'Không tìm thấy gói vay trong tổ chức hiện tại.');
  return pkg;
}
function lenderApplicationDto(snapshot, app) {
  return {
    id: app.id, orgId: app.orgId, packageId: app.packageId, packageName: byId(snapshot.packages, app.packageId)?.name,
    borrowerUserId: app.borrowerUserId, borrowerLabel: app.borrowerLabel, requestedAmountVnd: app.requestedAmountVnd,
    termMonths: app.termMonths, termsSnapshot: clone(app.termsSnapshot), assigneeUserId: app.assigneeUserId,
    status: app.status, workProgress: app.workProgress, submittedAt: app.submittedAt,
    ...(app.borrowerProfileVersion !== undefined ? { borrowerProfileVersion: app.borrowerProfileVersion } : {}),
    ...(app.scoreFixtureVersion ? { scoreFixtureVersion: app.scoreFixtureVersion } : {}),
    ...(app.recipientAccountSnapshot ? { recipientAccountSnapshot: { institutionName: app.recipientAccountSnapshot.institutionName, label: app.recipientAccountSnapshot.label } } : {})
  };
}
function clearMemberAssignments(snapshot, session, orgId, userId) {
  for (const app of snapshot.applications) {
    if (app.orgId === orgId && app.assigneeUserId === userId) {
      app.assigneeUserId = null;
      audit(snapshot, session, orgId, 'APPLICATION_UNASSIGNED', app.id);
    }
  }
}
function disbursementRequestKey(session, requestId) {
  ensure(typeof requestId === 'string' && requestId.trim() && requestId.length <= 120, 'VALIDATION', 'requestId là bắt buộc, tối đa 120 ký tự.', { requestId: 'requestId không hợp lệ.' });
  return 'demo-disbursement:' + session.userId + ':' + requestId.trim();
}
function confirmDemoDisbursement(snapshot, session, input, app) {
  requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
  const requestKey = disbursementRequestKey(session, input.requestId);
  const content = JSON.stringify({ applicationId: app.id, action: 'CONFIRM' });
  const previous = snapshot.idempotency[requestKey];
  if (previous) {
    ensure(previous.content === content, 'CONFLICT', 'requestId đã được dùng cho yêu cầu giải ngân khác.');
    return clone(previous.result);
  }
  ensure(app.status === 'FINTRUST_APPROVED', 'CONFLICT', 'Chỉ hồ sơ đã được Admin FinTrust duyệt mới được giải ngân.');
  const disbursement = snapshot.disbursements.find((item) => item.applicationId === app.id);
  ensure(disbursement, 'CONFLICT', 'Không tìm thấy lệnh giải ngân đã được Admin mở.');
  ensure(disbursement.status !== 'BANK_DECLINED', 'CONFLICT', 'Lệnh giải ngân đã bị ngân hàng từ chối.');
  if (disbursement.status === 'DISBURSED') {
    const ledger = snapshot.ledgerEntries.find((item) => item.applicationId === app.id);
    const result = { disbursement: clone(disbursement), receipt: clone(ledger?.receipt || null), duplicate: true };
    snapshot.idempotency[requestKey] = { content, result };
    return result;
  }
  ensure(disbursement.status === 'PENDING_BANK_CONFIRMATION', 'CONFLICT', 'Lệnh giải ngân không ở trạng thái chờ ngân hàng.');
  const account = snapshot.demoBankAccounts.find((item) => item.id === app.recipientBankAccountId && item.userId === app.borrowerUserId);
  const link = snapshot.bankLinks.find((item) => item.userId === app.borrowerUserId && item.accountId === app.recipientBankAccountId && item.status === 'LINKED');
  if (!account || account.status !== 'ACTIVE' || !link) {
    disbursement.deferredReason = 'Tài khoản nhận đã khóa theo hồ sơ hiện không còn liên kết hoặc hoạt động.';
    disbursement.lastAttemptAt = nowIso();
    audit(snapshot, session, app.orgId, 'DEMO_DISBURSEMENT_DEFERRED', app.id);
    const result = { disbursement: clone(disbursement), receipt: null, duplicate: false };
    snapshot.idempotency[requestKey] = { content, result };
    return result;
  }
  ensure(!snapshot.ledgerEntries.some((item) => item.applicationId === app.id), 'CONFLICT', 'Hồ sơ đã có bút toán demo; không thể ghi có thêm lần nữa.');
  const timestamp = nowIso();
  const receipt = {
    id: slugId('receipt'), reference: slugId('SIM-CREDIT'), applicationId: app.id, accountId: account.id,
    amountVnd: app.requestedAmountVnd, creditedAt: timestamp, balanceAfterVnd: account.balanceVnd + app.requestedAmountVnd
  };
  account.balanceVnd = receipt.balanceAfterVnd;
  const ledger = { id: slugId('ledger'), applicationId: app.id, accountId: account.id, amountVnd: app.requestedAmountVnd, direction: 'CREDIT', createdAt: timestamp, receipt };
  snapshot.ledgerEntries.push(ledger);
  disbursement.status = 'DISBURSED';
  disbursement.decidedBy = session.userId;
  disbursement.decidedAt = timestamp;
  disbursement.lastAttemptAt = timestamp;
  disbursement.deferredReason = null;
  const loan = {
    id: slugId('loan'), applicationId: app.id, orgId: app.orgId, principalVnd: app.requestedAmountVnd, status: 'REPAYING',
    accountId: account.id, disbursedAt: timestamp
  };
  snapshot.loans.unshift(loan);
  const monthlyPayment = estimate(app.termsSnapshot, app.requestedAmountVnd, app.termMonths).monthlyVnd;
  for (let index = 1; index <= app.termMonths; index += 1) {
    snapshot.repayments.unshift({ id: slugId('repay'), loanId: loan.id, dueAt: plusDays(index * 30), amountVnd: monthlyPayment, status: 'DUE', installmentNumber: index });
  }
  snapshot.transactions.unshift({ id: slugId('tx'), orgId: app.orgId, applicationId: app.id, reference: receipt.reference, status: 'CONFIRMED', createdAt: timestamp });
  audit(snapshot, session, app.orgId, 'DEMO_DISBURSEMENT_CONFIRMED', app.id);
  notify(snapshot, app.borrowerUserId, null, 'Khoản vay mô phỏng đã được giải ngân vào tài khoản demo đã chọn.', 'DEMO_DISBURSED', app.id);
  notify(snapshot, 'user-admin', null, 'Ngân hàng đã xác nhận giải ngân mô phỏng.', 'DEMO_DISBURSED', app.id);
  const result = { disbursement: clone(disbursement), receipt: clone(receipt), duplicate: false };
  snapshot.idempotency[requestKey] = { content, result };
  return result;
}
function declineDemoDisbursement(snapshot, session, input, app) {
  requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
  const requestKey = disbursementRequestKey(session, input.requestId);
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  ensure(reason.length > 0 && reason.length <= 500, 'VALIDATION', 'Lý do từ chối giải ngân là bắt buộc, tối đa 500 ký tự.', { reason: 'Nhập lý do tối đa 500 ký tự.' });
  const content = JSON.stringify({ applicationId: app.id, action: 'DECLINE', reason });
  const previous = snapshot.idempotency[requestKey];
  if (previous) {
    ensure(previous.content === content, 'CONFLICT', 'requestId đã được dùng cho yêu cầu giải ngân khác.');
    return clone(previous.result);
  }
  ensure(app.status === 'FINTRUST_APPROVED', 'CONFLICT', 'Chỉ hồ sơ đã được Admin FinTrust duyệt mới được từ chối giải ngân.');
  const disbursement = snapshot.disbursements.find((item) => item.applicationId === app.id);
  ensure(disbursement?.status === 'PENDING_BANK_CONFIRMATION', 'CONFLICT', 'Lệnh giải ngân không ở trạng thái chờ ngân hàng.');
  const timestamp = nowIso();
  disbursement.status = 'BANK_DECLINED';
  disbursement.reason = reason;
  disbursement.decidedBy = session.userId;
  disbursement.decidedAt = timestamp;
  audit(snapshot, session, app.orgId, 'DEMO_DISBURSEMENT_DECLINED', app.id);
  notify(snapshot, app.borrowerUserId, null, 'Ngân hàng đã từ chối giải ngân mô phỏng: ' + reason, 'BANK_DECLINED', app.id);
  notify(snapshot, 'user-admin', null, 'Ngân hàng đã từ chối giải ngân mô phỏng.', 'BANK_DECLINED', app.id);
  const result = { disbursement: clone(disbursement), receipt: null, duplicate: false };
  snapshot.idempotency[requestKey] = { content, result };
  return result;
}
function lenderOperation(snapshot, session, operation, input) {
  const activeOrganizationOperations = [
    'listStaff', 'invite', 'acceptDemoInvitation', 'setMemberRole', 'revokeMember', 'listLoans', 'listNotifications',
    'getAssessmentReport', 'confirmDemoDisbursement', 'declineDemoDisbursement'
  ];
  const operations = [
    'getOrganization', 'submitOrganization', 'listPackages', 'getPackage', 'createPackage', 'updatePackage', 'changePackageStatus',
    'listApplications', 'getApplication', 'assignApplication', 'updateProgress', 'getOrgMemberNames', ...activeOrganizationOperations
  ];
  ensure(operations.includes(operation), 'NOT_FOUND', 'Không có operation lender này.');
  requireLender(session);
  const org = orgOf(snapshot, session.orgId);
  ensure(org, 'NOT_FOUND', 'Không tìm thấy tổ chức của phiên hiện tại.');
  if (activeOrganizationOperations.includes(operation)) {
    ensure(org.status === 'ACTIVE', 'FORBIDDEN', 'Tổ chức phải đang hoạt động để sử dụng chức năng này.');
  }
  if (operation === 'getOrganization') return clone(org);
  if (operation === 'listStaff') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    const members = snapshot.memberships
      .filter((member) => member.orgId === org.id)
      .map((member) => {
        const user = byId(snapshot.users, member.userId);
        return { ...clone(member), displayName: user?.displayName || 'Tài khoản demo', email: user?.email || '' };
      });
    const invitations = snapshot.invitations.filter((invitation) => invitation.orgId === org.id).map(clone);
    return { members, invitations };
  }
  if (operation === 'invite') {
    requireLender(session, ['LENDER_OWNER']);
    const email = normalizeEmail(input.email);
    const errors = {};
    if (!/^[a-z0-9._%+-]+@example\.invalid$/.test(email)) errors.email = 'Dùng địa chỉ email demo có miền example.invalid.';
    if (!['LENDER_MANAGER', 'LENDER_STAFF'].includes(input.role)) errors.role = 'Chọn LENDER_MANAGER hoặc LENDER_STAFF.';
    ensure(Object.keys(errors).length === 0, 'VALIDATION', 'Thông tin lời mời chưa hợp lệ.', errors);
    const user = snapshot.users.find((item) => normalizeEmail(item.email) === email);
    const activeMember = user && snapshot.memberships.some((member) => member.orgId === org.id && member.userId === user.id && member.status === 'ACTIVE');
    ensure(!activeMember, 'CONFLICT', 'Địa chỉ này đã là thành viên đang hoạt động của tổ chức.');
    const pendingInvitation = snapshot.invitations.find((item) => item.orgId === org.id && item.email === email && item.status === 'PENDING');
    ensure(!pendingInvitation, 'CONFLICT', 'Tổ chức đã có lời mời đang chờ cho địa chỉ này.');
    const invitation = { id: slugId('invite'), orgId: org.id, email, role: input.role, status: 'PENDING', createdAt: nowIso() };
    snapshot.invitations.unshift(invitation);
    audit(snapshot, session, org.id, 'MEMBER_INVITED', invitation.id);
    return clone(invitation);
  }
  if (operation === 'acceptDemoInvitation') {
    requireLender(session, ['LENDER_OWNER']);
    ensure(typeof input.invitationId === 'string' && input.invitationId, 'VALIDATION', 'Thiếu mã lời mời.', { invitationId: 'Mã lời mời là bắt buộc.' });
    const invitation = snapshot.invitations.find((item) => item.id === input.invitationId && item.orgId === org.id);
    ensure(invitation, 'NOT_FOUND', 'Không tìm thấy lời mời trong tổ chức hiện tại.');
    ensure(invitation.status === 'PENDING', 'CONFLICT', 'Lời mời không còn ở trạng thái chờ.');
    let user = snapshot.users.find((item) => normalizeEmail(item.email) === invitation.email);
    ensure(!user || user.kind === 'LENDER', 'CONFLICT', 'Địa chỉ demo đang được gắn với loại tài khoản khác.');
    if (!user) {
      user = { id: slugId('user'), displayName: displayNameFromEmail(invitation.email), email: invitation.email, kind: 'LENDER' };
      snapshot.users.push(user);
    }
    let member = snapshot.memberships.find((item) => item.orgId === org.id && item.userId === user.id);
    ensure(!member || member.status !== 'ACTIVE', 'CONFLICT', 'Tài khoản đã là thành viên đang hoạt động của tổ chức.');
    if (member) {
      member.role = invitation.role;
      member.status = 'ACTIVE';
    } else {
      member = { orgId: org.id, userId: user.id, role: invitation.role, status: 'ACTIVE' };
      snapshot.memberships.push(member);
    }
    invitation.status = 'ACCEPTED';
    audit(snapshot, session, org.id, 'INVITATION_ACCEPTED', invitation.id);
    return clone(member);
  }
  if (operation === 'setMemberRole') {
    requireLender(session, ['LENDER_OWNER']);
    ensure(typeof input.userId === 'string' && input.userId, 'VALIDATION', 'Thiếu mã thành viên.', { userId: 'Mã thành viên là bắt buộc.' });
    ensure(['LENDER_MANAGER', 'LENDER_STAFF'].includes(input.role), 'VALIDATION', 'Vai trò thành viên không hợp lệ.', { role: 'Chọn LENDER_MANAGER hoặc LENDER_STAFF.' });
    const member = snapshot.memberships.find((item) => item.orgId === org.id && item.userId === input.userId && item.status === 'ACTIVE');
    ensure(member, 'NOT_FOUND', 'Không tìm thấy thành viên đang hoạt động trong tổ chức hiện tại.');
    ensure(member.role !== 'LENDER_OWNER', 'FORBIDDEN', 'Không thể đổi quyền Owner.');
    const previousRole = member.role;
    if (previousRole === input.role) return clone(member);
    member.role = input.role;
    audit(snapshot, session, org.id, 'MEMBER_ROLE_CHANGED', member.userId);
    if (previousRole === 'LENDER_STAFF' && input.role === 'LENDER_MANAGER') {
      clearMemberAssignments(snapshot, session, org.id, member.userId);
    }
    return clone(member);
  }
  if (operation === 'revokeMember') {
    requireLender(session, ['LENDER_OWNER']);
    ensure(typeof input.userId === 'string' && input.userId, 'VALIDATION', 'Thiếu mã thành viên.', { userId: 'Mã thành viên là bắt buộc.' });
    const member = snapshot.memberships.find((item) => item.orgId === org.id && item.userId === input.userId && item.status === 'ACTIVE');
    ensure(member, 'NOT_FOUND', 'Không tìm thấy thành viên đang hoạt động trong tổ chức hiện tại.');
    ensure(member.role !== 'LENDER_OWNER', 'FORBIDDEN', 'Không thể thu hồi quyền Owner.');
    const previousRole = member.role;
    member.status = 'REVOKED';
    for (const [token, storedSession] of Object.entries(snapshot.sessions)) {
      if (storedSession.userId === member.userId && storedSession.orgId === org.id) delete snapshot.sessions[token];
    }
    audit(snapshot, session, org.id, 'MEMBER_REVOKED', member.userId);
    if (previousRole === 'LENDER_STAFF') clearMemberAssignments(snapshot, session, org.id, member.userId);
    return clone(member);
  }
  if (operation === 'listLoans') {
    const visibleApplicationIds = new Set(snapshot.applications
      .filter((app) => app.orgId === org.id && (session.role !== 'LENDER_STAFF' || app.assigneeUserId === session.userId))
      .map((app) => app.id));
    return snapshot.loans
      .filter((loan) => loan.orgId === org.id && (session.role !== 'LENDER_STAFF' || visibleApplicationIds.has(loan.applicationId)))
      .map((loan) => ({
        loan: clone(loan),
        repayments: snapshot.repayments.filter((repayment) => repayment.loanId === loan.id)
          .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.id.localeCompare(b.id)).map(clone)
      }));
  }
  if (operation === 'listNotifications') {
    return notificationsForSession(snapshot, session);
  }
  if (operation === 'getOrgMemberNames') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    return Object.fromEntries(snapshot.memberships
      .filter((member) => member.orgId === org.id && member.status === 'ACTIVE' &&
        (input.activeStaffOnly !== true || member.role === 'LENDER_STAFF'))
      .map(({ userId }) => [userId, byId(snapshot.users, userId)?.displayName || 'Tài khoản demo']));
  }
  if (operation === 'submitOrganization') {
    requireLender(session, ['LENDER_OWNER']);
    ensure(['DRAFT', 'REJECTED'].includes(org.status), 'CONFLICT', 'Tổ chức không ở trạng thái có thể gửi xác minh.');
    org.summary = String(input.summary || '').trim() || org.summary;
    org.status = 'PENDING_VERIFICATION';
    audit(snapshot, session, org.id, 'ORGANIZATION_SUBMITTED', org.id);
    return clone(org);
  }
  if (operation === 'listPackages') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    return snapshot.packages.filter((pkg) => pkg.orgId === org.id).map(packageView);
  }
  if (operation === 'getPackage') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    return packageView(findOrgPackage(snapshot, session, input.id));
  }
  if (operation === 'createPackage') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    const value = validatePackageInput(input);
    const timestamp = nowIso();
    const pkg = { id: slugId('pkg'), orgId: org.id, ...value, status: 'DRAFT', publishedAt: null, createdBy: session.userId, createdAt: timestamp, updatedAt: timestamp };
    snapshot.packages.unshift(pkg);
    audit(snapshot, session, org.id, 'PACKAGE_CREATED', pkg.id);
    return packageView(pkg);
  }
  if (operation === 'updatePackage') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    const pkg = findOrgPackage(snapshot, session, input.id);
    ensure(!['CLOSED', 'EXPIRED'].includes(effectiveStatus(pkg)), 'CONFLICT', 'Gói đã đóng hoặc hết hạn, không thể sửa.');
    Object.assign(pkg, validatePackageInput(input), { updatedAt: nowIso() });
    audit(snapshot, session, org.id, 'PACKAGE_UPDATED', pkg.id);
    return packageView(pkg);
  }
  if (operation === 'changePackageStatus') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    const pkg = findOrgPackage(snapshot, session, input.id);
    const action = input.action;
    ensure(!['EXPIRED', 'CLOSED'].includes(effectiveStatus(pkg)), 'CONFLICT', 'Gói đã đóng hoặc hết hạn, không thể đổi trạng thái.');
    if (action === 'PUBLISH') {
      ensure(pkg.status === 'DRAFT', 'CONFLICT', 'Chỉ gói nháp mới có thể công bố.');
      ensure(org.status === 'ACTIVE', 'CONFLICT', 'Tổ chức phải được duyệt trước khi công bố gói.');
      pkg.status = 'OPEN'; pkg.publishedAt = nowIso();
    } else if (action === 'PAUSE') {
      ensure(pkg.status === 'OPEN', 'CONFLICT', 'Chỉ gói đang mở mới có thể tạm dừng.'); pkg.status = 'PAUSED';
    } else if (action === 'RESUME') {
      ensure(pkg.status === 'PAUSED', 'CONFLICT', 'Chỉ gói đang tạm dừng mới có thể mở lại.');
      ensure(org.status === 'ACTIVE', 'CONFLICT', 'Tổ chức phải hoạt động để mở lại gói.'); pkg.status = 'OPEN';
    } else if (action === 'CLOSE') {
      ensure(pkg.status === 'OPEN' || pkg.status === 'PAUSED', 'CONFLICT', 'Chỉ gói đang mở hoặc tạm dừng mới có thể đóng.'); pkg.status = 'CLOSED';
    } else fail('VALIDATION', 'action không hợp lệ.', { action: 'Chọn PUBLISH, PAUSE, RESUME hoặc CLOSE.' });
    pkg.updatedAt = nowIso();
    audit(snapshot, session, org.id, 'PACKAGE_' + action, pkg.id);
    return packageView(pkg);
  }
  if (operation === 'listApplications') {
    const query = normalizeText(input.q || '');
    return snapshot.applications.filter((app) => {
      const packageName = byId(snapshot.packages, app.packageId)?.name || '';
      const matchesQuery = !query || normalizeText(app.id + ' ' + app.borrowerLabel + ' ' + packageName).includes(query);
      return app.orgId === org.id &&
        (session.role !== 'LENDER_STAFF' || app.assigneeUserId === session.userId) &&
        (!input.status || app.status === input.status) &&
        matchesQuery;
    }).sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt) || a.id.localeCompare(b.id)).map((app) => lenderApplicationDto(snapshot, app));
  }
  if (operation === 'getApplication') {
    const app = snapshot.applications.find((item) => item.id === input.id && item.orgId === org.id && (session.role !== 'LENDER_STAFF' || item.assigneeUserId === session.userId));
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong phạm vi phiên hiện tại.');
    return { application: lenderApplicationDto(snapshot, app), assessment: clone(snapshot.assessments.find((item) => item.applicationId === app.id) || null), transaction: clone(snapshot.transactions.find((item) => item.applicationId === app.id && item.orgId === org.id) || null) };
  }
  if (operation === 'getAssessmentReport') {
    const app = snapshot.applications.find((item) => item.id === input.applicationId && item.orgId === org.id && (session.role !== 'LENDER_STAFF' || item.assigneeUserId === session.userId));
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong phạm vi phiên hiện tại.');
    const report = assessmentReportFor(snapshot, app.id);
    ensure(report, 'NOT_FOUND', 'Hồ sơ chưa có báo cáo phân tích mô phỏng.');
    return {
      application: lenderApplicationDto(snapshot, app), report: clone(report),
      finTrustDecision: clone(snapshot.adminDecisions.find((item) => item.applicationId === app.id) || null),
      disbursement: clone(snapshot.disbursements.find((item) => item.applicationId === app.id) || null)
    };
  }
  if (operation === 'confirmDemoDisbursement' || operation === 'declineDemoDisbursement') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    const app = snapshot.applications.find((item) => item.id === input.applicationId && item.orgId === org.id);
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong tổ chức hiện tại.');
    return operation === 'confirmDemoDisbursement'
      ? confirmDemoDisbursement(snapshot, session, input, app)
      : declineDemoDisbursement(snapshot, session, input, app);
  }
  if (operation === 'assignApplication') {
    requireLender(session, ['LENDER_OWNER', 'LENDER_MANAGER']);
    ensure(typeof input.id === 'string' && input.id, 'VALIDATION', 'Thiếu mã hồ sơ.', { id: 'Mã hồ sơ là bắt buộc.' });
    ensure(typeof input.userId === 'string' && input.userId, 'VALIDATION', 'Thiếu nhân viên được phân công.', { userId: 'Chọn một tài khoản Staff đang hoạt động.' });
    const app = snapshot.applications.find((item) => item.id === input.id && item.orgId === org.id);
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong tổ chức hiện tại.');
    const member = snapshot.memberships.find((item) => item.orgId === org.id && item.userId === input.userId && item.status === 'ACTIVE' && item.role === 'LENDER_STAFF');
    ensure(member, 'VALIDATION', 'Nhân viên phải là Staff đang hoạt động trong cùng tổ chức.', { userId: 'Chọn Staff đang hoạt động thuộc tổ chức này.' });
    app.assigneeUserId = member.userId;
    audit(snapshot, session, org.id, 'APPLICATION_ASSIGNED', app.id);
    return lenderApplicationDto(snapshot, app);
  }
  if (operation === 'updateProgress') {
    ensure(typeof input.id === 'string' && input.id, 'VALIDATION', 'Thiếu mã hồ sơ.', { id: 'Mã hồ sơ là bắt buộc.' });
    const validProgress = ['NEW', 'IN_PROGRESS', 'NEEDS_MANAGER'];
    ensure(validProgress.includes(input.progress), 'VALIDATION', 'Tiến độ hồ sơ không hợp lệ.', { progress: 'Chọn NEW, IN_PROGRESS hoặc NEEDS_MANAGER.' });
    const app = snapshot.applications.find((item) => item.id === input.id && item.orgId === org.id && (session.role !== 'LENDER_STAFF' || item.assigneeUserId === session.userId));
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong phạm vi phiên hiện tại.');
    app.workProgress = input.progress;
    audit(snapshot, session, org.id, 'APPLICATION_PROGRESS_UPDATED', app.id);
    return lenderApplicationDto(snapshot, app);
  }
  fail('NOT_IMPLEMENTED', 'Chức năng chưa sẵn sàng.');
}
function adminOperation(snapshot, session, operation, input) {
  const operations = ['listOrganizations', 'getOrganization', 'changeOrganizationStatus', 'listPackages', 'listMembers', 'listTransactions', 'listAuditLogs', 'listReviewQueue', 'getAssessmentReport', 'getFinTrustDecision', 'recordFinTrustAdminDecision', 'listNotifications'];
  ensure(operations.includes(operation), 'NOT_FOUND', 'Không có operation admin này.');
  requireAdmin(session);
  if (operation === 'listNotifications') return notificationsForSession(snapshot, session);
  if (operation === 'listReviewQueue') {
    return snapshot.applications
      .filter((app) => app.status === 'WAITING_FINTRUST_ADMIN')
      .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || a.id.localeCompare(b.id))
      .map((app) => ({ application: lenderApplicationDto(snapshot, app), report: (() => { const report = assessmentReportFor(snapshot, app.id); return report && { id: report.id, version: report.version, generatedAt: report.generatedAt }; })() }));
  }
  if (operation === 'getAssessmentReport') {
    const app = byId(snapshot.applications, input.applicationId);
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ.');
    const report = assessmentReportFor(snapshot, app.id);
    ensure(report, 'NOT_FOUND', 'Hồ sơ chưa có báo cáo phân tích mô phỏng.');
    return { application: lenderApplicationDto(snapshot, app), report: clone(report), decision: clone(snapshot.adminDecisions.find((item) => item.applicationId === app.id) || null) };
  }
  if (operation === 'getFinTrustDecision') {
    const app = byId(snapshot.applications, input.applicationId);
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ.');
    return { applicationId: app.id, decision: clone(snapshot.adminDecisions.find((item) => item.applicationId === app.id) || null), disbursement: clone(snapshot.disbursements.find((item) => item.applicationId === app.id) || null) };
  }
  if (operation === 'recordFinTrustAdminDecision') {
    const applicationId = input.applicationId;
    const requestId = typeof input.requestId === 'string' ? input.requestId.trim() : '';
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    const decisionType = input.decision;
    ensure(typeof applicationId === 'string' && applicationId, 'VALIDATION', 'applicationId là bắt buộc.', { applicationId: 'Chọn hồ sơ.' });
    ensure(requestId && requestId.length <= 120, 'VALIDATION', 'requestId là bắt buộc, tối đa 120 ký tự.', { requestId: 'requestId không hợp lệ.' });
    ensure(reason.length > 0 && reason.length <= 500, 'VALIDATION', 'Lý do quyết định là bắt buộc, tối đa 500 ký tự.', { reason: 'Nhập lý do tối đa 500 ký tự.' });
    ensure(['APPROVE', 'DECLINE', 'NEEDS_MORE_INFO'].includes(decisionType), 'VALIDATION', 'Quyết định không hợp lệ.', { decision: 'Chọn APPROVE, DECLINE hoặc NEEDS_MORE_INFO.' });
    const requestKey = 'fintrust-decision:' + session.userId + ':' + requestId;
    const content = JSON.stringify({ applicationId, decision: decisionType, reason });
    const previous = snapshot.idempotency[requestKey];
    if (previous) {
      ensure(previous.content === content, 'CONFLICT', 'requestId đã được dùng cho quyết định khác.');
      return clone(previous.result);
    }
    const app = byId(snapshot.applications, applicationId);
    ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ.');
    ensure(app.status === 'WAITING_FINTRUST_ADMIN' && assessmentReportFor(snapshot, app.id), 'CONFLICT', 'Chỉ hồ sơ có báo cáo và đang chờ Admin mới được quyết định.');
    const timestamp = nowIso();
    const decision = { id: slugId('decision'), applicationId: app.id, reportId: app.analysisReportId, decision: decisionType, reason, actorId: session.userId, decidedAt: timestamp };
    snapshot.adminDecisions.unshift(decision);
    app.status = decisionType === 'APPROVE' ? 'FINTRUST_APPROVED' : decisionType === 'DECLINE' ? 'FINTRUST_DECLINED' : 'NEEDS_MORE_INFO';
    if (decisionType === 'APPROVE') {
      snapshot.disbursements.unshift({
        id: slugId('disbursement'), applicationId: app.id, orgId: app.orgId, status: 'PENDING_BANK_CONFIRMATION',
        recipientAccountId: app.recipientBankAccountId, createdAt: timestamp, adminDecisionId: decision.id
      });
      for (const member of snapshot.memberships.filter((item) => item.orgId === app.orgId && item.status === 'ACTIVE')) {
        notify(snapshot, member.userId, app.orgId, 'FinTrust đã duyệt hồ sơ; đang chờ Owner/Manager quyết định giải ngân mô phỏng.', 'PENDING_BANK_CONFIRMATION', app.id);
      }
      notify(snapshot, app.borrowerUserId, null, 'FinTrust đã duyệt hồ sơ mô phỏng; ngân hàng đang xem xét giải ngân.', 'FINTRUST_APPROVED', app.id);
    } else {
      notify(snapshot, app.borrowerUserId, null,
        decisionType === 'DECLINE' ? 'FinTrust đã từ chối hồ sơ mô phỏng: ' + reason : 'FinTrust cần bổ sung thông tin: ' + reason,
        decisionType === 'DECLINE' ? 'FINTRUST_DECLINED' : 'NEEDS_MORE_INFO', app.id);
    }
    audit(snapshot, session, app.orgId, 'FINTRUST_ADMIN_' + decisionType, app.id);
    const result = { application: lenderApplicationDto(snapshot, app), decision: clone(decision), disbursement: clone(snapshot.disbursements.find((item) => item.applicationId === app.id) || null) };
    snapshot.idempotency[requestKey] = { content, result };
    return result;
  }
  if (operation === 'listOrganizations') return clone(snapshot.organizations);
  if (operation === 'getOrganization') {
    const org = orgOf(snapshot, input.id); ensure(org, 'NOT_FOUND', 'Không tìm thấy tổ chức.'); return clone(org);
  }
  if (operation === 'changeOrganizationStatus') {
    const org = orgOf(snapshot, input.id); ensure(org, 'NOT_FOUND', 'Không tìm thấy tổ chức.');
    const action = input.action;
    if (action === 'APPROVE') { ensure(org.status === 'PENDING_VERIFICATION', 'CONFLICT', 'Chỉ tổ chức chờ xác minh mới được duyệt.'); org.status = 'ACTIVE'; }
    else if (action === 'REJECT') { ensure(org.status === 'PENDING_VERIFICATION', 'CONFLICT', 'Chỉ tổ chức chờ xác minh mới được từ chối.'); org.status = 'REJECTED'; }
    else if (action === 'SUSPEND') { ensure(org.status === 'ACTIVE', 'CONFLICT', 'Chỉ tổ chức đang hoạt động mới được tạm khóa.'); org.status = 'SUSPENDED'; }
    else if (action === 'REACTIVATE') { ensure(org.status === 'SUSPENDED', 'CONFLICT', 'Chỉ tổ chức đang tạm khóa mới được mở lại.'); org.status = 'ACTIVE'; }
    else fail('VALIDATION', 'action không hợp lệ.', { action: 'Chọn APPROVE, REJECT, SUSPEND hoặc REACTIVATE.' });
    audit(snapshot, session, org.id, 'ORGANIZATION_' + action, org.id);
    return clone(org);
  }
  if (operation === 'listPackages') return snapshot.packages.map((pkg) => ({ ...packageView(pkg), organization: publicOrg(orgOf(snapshot, pkg.orgId)) }));
  if (operation === 'listMembers') return snapshot.memberships.map((member) => {
    const user = byId(snapshot.users, member.userId);
    return { ...clone(member), displayName: user?.displayName || 'Tài khoản demo', email: user?.email || '' };
  });
  if (operation === 'listTransactions') return clone(snapshot.transactions.map(({ id, orgId, applicationId, reference, status, createdAt }) => ({ id, orgId, applicationId, reference, status, createdAt })));
  if (operation === 'listAuditLogs') return clone(snapshot.auditLogs.filter((item) => (!input.orgId || item.orgId === input.orgId) && (!input.action || item.action === input.action)));
}
function borrowerApplicationDto(snapshot, app) {
  const pkg = byId(snapshot.packages, app.packageId);
  return { id: app.id, orgId: app.orgId, organizationName: orgOf(snapshot, app.orgId)?.name || 'Tổ chức demo', packageId: app.packageId, packageName: pkg?.name || 'Gói demo', borrowerUserId: app.borrowerUserId, borrowerLabel: app.borrowerLabel, requestedAmountVnd: app.requestedAmountVnd, termMonths: app.termMonths, termsSnapshot: clone(app.termsSnapshot), status: app.status, submittedAt: app.submittedAt };
}
function validateApplicationRequest(input) {
  const errors = {};
  if (typeof input.packageId !== 'string' || !input.packageId) errors.packageId = 'Chọn một gói vay.';
  if (!Number.isInteger(input.amountVnd) || input.amountVnd < 1) errors.amountVnd = 'Số tiền phải là số nguyên dương.';
  if (!Number.isInteger(input.termMonths) || input.termMonths < 1) errors.termMonths = 'Kỳ hạn phải là số tháng nguyên dương.';
  if (typeof input.requestId !== 'string' || !input.requestId.trim() || input.requestId.length > 120) errors.requestId = 'requestId là bắt buộc, tối đa 120 ký tự.';
  ensure(Object.keys(errors).length === 0, 'VALIDATION', 'Thông tin hồ sơ chưa hợp lệ.', errors);
}
function submitApplication(snapshot, session, input) {
  requireBorrower(session);
  validateApplicationRequest(input);
  const content = JSON.stringify({ packageId: input.packageId, amountVnd: input.amountVnd, termMonths: input.termMonths });
  const key = session.userId + ':' + input.requestId.trim();
  const previous = snapshot.idempotency[key];
  if (previous) {
    ensure(previous.content === content, 'CONFLICT', 'requestId đã được dùng với nội dung khác.');
    const existing = snapshot.applications.find((app) => app.id === previous.applicationId);
    ensure(existing, 'STORAGE_ERROR', 'Không tìm thấy hồ sơ của requestId đã lưu.');
    return { data: borrowerApplicationDto(snapshot, existing), created: false };
  }
  const pkg = requirePublicPackage(snapshot, input.packageId);
  ensure(Number.isInteger(input.amountVnd) && input.amountVnd >= pkg.terms.minAmountVnd && input.amountVnd <= pkg.terms.maxAmountVnd, 'VALIDATION', 'Số tiền nằm ngoài điều khoản gói.', { amountVnd: 'Nhập số tiền trong giới hạn của gói.' });
  ensure(Number.isInteger(input.termMonths) && input.termMonths >= pkg.terms.minTermMonths && input.termMonths <= pkg.terms.maxTermMonths, 'VALIDATION', 'Kỳ hạn nằm ngoài điều khoản gói.', { termMonths: 'Nhập kỳ hạn trong giới hạn của gói.' });
  const readiness = requireApplicationReadiness(snapshot, session.userId);
  const borrower = byId(snapshot.users, session.userId);
  const profile = snapshot.borrowerProfiles[session.userId] || { version: 0 };
  const assessment = snapshot.borrowerAssessments[session.userId] || { fts: null, readinessStatus: 'INSUFFICIENT_DATA' };
  const recipientAccount = byId(snapshot.demoBankAccounts, readiness.linkedAccountId);
  const app = {
    id: slugId('app'), orgId: pkg.orgId, packageId: pkg.id, borrowerUserId: session.userId, borrowerLabel: borrower.displayName,
    requestedAmountVnd: input.amountVnd, termMonths: input.termMonths, termsSnapshot: clone(pkg.terms), assigneeUserId: null,
    status: 'ANALYZING', workProgress: 'NEW', submittedAt: nowIso(),
    borrowerProfileVersion: profile.version,
    scoreFixtureVersion: snapshot.borrowerScoreComponents[session.userId]?.version || 'score-fixture-v1',
    recipientBankAccountId: recipientAccount.id,
    recipientAccountSnapshot: { id: recipientAccount.id, institutionName: recipientAccount.institutionName, label: recipientAccount.label },
    consentId: snapshot.bankLinks.find((link) => link.userId === session.userId && link.accountId === recipientAccount.id)?.consentId,
    idempotencyRequestId: input.requestId.trim()
  };
  snapshot.applications.unshift(app);
  generateAssessmentReport(snapshot, app);
  snapshot.idempotency[key] = { content, applicationId: app.id };
  audit(snapshot, session, pkg.orgId, 'APPLICATION_SUBMITTED', app.id);
  return { data: borrowerApplicationDto(snapshot, app), created: true };
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1024 * 1024) fail('VALIDATION', 'Request body vượt quá giới hạn 1 MB.');
  }
  if (!body) return {};
  let parsed;
  try { parsed = JSON.parse(body); } catch { fail('VALIDATION', 'JSON body không hợp lệ.'); }
  ensure(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'VALIDATION', 'JSON body phải là object.');
  return parsed;
}
function send(res, status, value) {
  const payload = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload), 'Cache-Control': 'no-store' });
  res.end(payload);
}
function withCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
}
async function dispatch(req, res) {
  withCors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  if (!pathname.startsWith(PREFIX)) { send(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy endpoint.' } }); return; }
  const route = pathname.slice(PREFIX.length) || '/';
  try {
    if (req.method === 'GET' && route === '/health') {
      send(res, 200, ok({ status: 'ok', service: 'fintrust-api', storage: 'ready', revision: state.revision })); return;
    }
    if (req.method === 'POST' && route === '/auth/register') {
      const input = await readJson(req);
      const result = await transact((snapshot) => registerAccount(snapshot, input));
      send(res, 201, ok(result)); return;
    }
    if (req.method === 'POST' && route === '/auth/login') {
      const input = await readJson(req);
      const result = await transact((snapshot) => loginAccount(snapshot, input));
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'GET' && route === '/demo/accounts') {
      const client = url.searchParams.get('client');
      ensure(client === 'web' || client === 'ios', 'VALIDATION', 'client phải là web hoặc ios.', { client: 'Chọn web hoặc ios.' });
      const accounts = state.users.filter((user) => client === 'ios' ? user.kind === 'BORROWER' : user.kind !== 'BORROWER').map((user) => userAccount(user, state)).filter(Boolean);
      send(res, 200, ok(accounts)); return;
    }
    if (req.method === 'POST' && route === '/demo/sessions') {
      const input = await readJson(req);
      const selected = await transact((snapshot) => selectAccount(snapshot, input));
      send(res, 201, ok(selected)); return;
    }
    if (route === '/demo/session' && req.method === 'GET') {
      const session = currentSession(req);
      send(res, 200, ok({ userId: session.userId, displayName: session.displayName, role: session.role, orgId: session.orgId })); return;
    }
    if (route === '/demo/session' && req.method === 'DELETE') {
      const session = currentSession(req);
      await transact((snapshot) => { delete snapshot.sessions[session.token]; return null; });
      send(res, 200, ok(null)); return;
    }
    if (req.method === 'GET' && route === '/notifications') {
      const session = currentSession(req);
      send(res, 200, ok(notificationsForSession(state, session))); return;
    }
    if (req.method === 'POST' && route === '/demo/reset') {
      const session = currentSession(req); requireAdmin(session);
      await transact((snapshot) => {
        const seed = seedState();
        for (const key of Object.keys(snapshot)) delete snapshot[key];
        Object.assign(snapshot, seed);
        return null;
      });
      send(res, 200, ok(null)); return;
    }
    if (req.method === 'GET' && route === '/public/packages') {
      send(res, 200, ok(publicPackageList(state, url.searchParams))); return;
    }
    const publicPackageMatch = route.match(/^\/public\/packages\/([^/]+)$/);
    if (req.method === 'GET' && publicPackageMatch) {
      const pkg = requirePublicPackage(state, decodeURIComponent(publicPackageMatch[1]));
      send(res, 200, ok(publicPackage(state, pkg))); return;
    }
    const estimateMatch = route.match(/^\/public\/packages\/([^/]+)\/estimate$/);
    if (req.method === 'POST' && estimateMatch) {
      const input = await readJson(req);
      const pkg = requirePublicPackage(state, decodeURIComponent(estimateMatch[1]));
      send(res, 200, ok(estimate(pkg.terms, input.amountVnd, input.termMonths))); return;
    }
    if (req.method === 'GET' && route === '/public/organizations') {
      send(res, 200, ok(state.organizations.filter((org) => org.status === 'ACTIVE').map(publicOrg))); return;
    }
    const publicOrgMatch = route.match(/^\/public\/organizations\/([^/]+)$/);
    if (req.method === 'GET' && publicOrgMatch) {
      const org = orgOf(state, decodeURIComponent(publicOrgMatch[1]));
      ensure(org && org.status === 'ACTIVE', 'NOT_FOUND', 'Không tìm thấy tổ chức công khai.');
      send(res, 200, ok(publicOrg(org))); return;
    }
    const lenderMatch = route.match(/^\/lender\/([^/]+)$/);
    if (req.method === 'POST' && lenderMatch) {
      const operation = decodeURIComponent(lenderMatch[1]);
      const input = await readJson(req);
      const writes = ['submitOrganization', 'createPackage', 'updatePackage', 'changePackageStatus', 'assignApplication', 'updateProgress', 'invite', 'acceptDemoInvitation', 'setMemberRole', 'revokeMember', 'confirmDemoDisbursement', 'declineDemoDisbursement'];
      const result = writes.includes(operation)
        ? await transact((snapshot) => lenderOperation(snapshot, currentSession(req, snapshot), operation, input))
        : lenderOperation(state, currentSession(req), operation, input);
      send(res, 200, ok(result)); return;
    }
    const adminMatch = route.match(/^\/admin\/([^/]+)$/);
    if (req.method === 'POST' && adminMatch) {
      const operation = decodeURIComponent(adminMatch[1]);
      const input = await readJson(req);
      const writes = ['changeOrganizationStatus', 'recordFinTrustAdminDecision'];
      const result = writes.includes(operation)
        ? await transact((snapshot) => adminOperation(snapshot, currentSession(req, snapshot), operation, input))
        : adminOperation(state, currentSession(req), operation, input);
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'GET' && route === '/borrower/profile') {
      const session = currentSession(req); requireBorrower(session);
      send(res, 200, ok(clone(state.borrowerProfiles[session.userId] || null))); return;
    }
    if (req.method === 'PUT' && route === '/borrower/profile') {
      const input = await readJson(req);
      const result = await transact((snapshot) => {
        const session = currentSession(req, snapshot); requireBorrower(session);
        const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
        const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
        ensure(fullName.length >= 2 && fullName.length <= 100, 'VALIDATION', 'Tên hồ sơ phải dài từ 2 đến 100 ký tự.', { fullName: 'Tên hồ sơ không hợp lệ.' });
        ensure(/^\+?[0-9]{8,15}$/.test(phone), 'VALIDATION', 'Số điện thoại chỉ chấp nhận dữ liệu demo 8–15 chữ số.', { phone: 'Số điện thoại demo không hợp lệ.' });
        const previous = snapshot.borrowerProfiles[session.userId] || { version: 0 };
        const profile = { userId: session.userId, fullName, phone, version: previous.version + 1, updatedAt: nowIso() };
        snapshot.borrowerProfiles[session.userId] = profile;
        const user = byId(snapshot.users, session.userId); user.displayName = fullName;
        audit(snapshot, session, null, 'BORROWER_PROFILE_UPDATED', session.userId);
        return clone(profile);
      });
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'GET' && route === '/borrower/identity') {
      const session = currentSession(req); requireBorrower(session);
      send(res, 200, ok(clone(state.identityVerifications[session.userId] || { status: 'UNVERIFIED', reference: null, verifiedAt: null }))); return;
    }
    if (req.method === 'POST' && route === '/borrower/identity/verify') {
      const input = await readJson(req);
      const result = await transact((snapshot) => {
        const session = currentSession(req, snapshot); requireBorrower(session);
        ensure(['ID-DEMO-001', 'ID-DEMO-RETRY'].includes(input.reference), 'VALIDATION', 'Chỉ nhận mã giấy tờ mô phỏng.', { reference: 'Dùng ID-DEMO-001 hoặc ID-DEMO-RETRY.' });
        const verification = input.reference === 'ID-DEMO-001'
          ? { status: 'VERIFIED', reference: input.reference, verifiedAt: nowIso() }
          : { status: 'RETRY_REQUIRED', reference: input.reference, verifiedAt: null };
        snapshot.identityVerifications[session.userId] = verification;
        audit(snapshot, session, null, 'BORROWER_IDENTITY_' + verification.status, session.userId);
        return clone(verification);
      });
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'GET' && route === '/borrower/bank-accounts') {
      const session = currentSession(req); requireBorrower(session);
      const linked = new Map(state.bankLinks.filter((item) => item.userId === session.userId).map((item) => [item.accountId, item]));
      const accounts = state.demoBankAccounts.filter((item) => item.userId === session.userId).map((account) => ({
        id: account.id, institutionName: account.institutionName, label: account.label, last4: account.last4, status: account.status,
        linked: linked.get(account.id)?.status === 'LINKED', isPrimary: linked.get(account.id)?.isPrimary === true
      }));
      send(res, 200, ok(accounts)); return;
    }
    if (req.method === 'POST' && route === '/borrower/bank-consents') {
      const input = await readJson(req);
      const result = await transact((snapshot) => {
        const session = currentSession(req, snapshot); requireBorrower(session);
        ensure(input.purpose === 'LOAN_APPLICATION_ASSESSMENT', 'VALIDATION', 'purpose consent không hợp lệ.', { purpose: 'Chọn LOAN_APPLICATION_ASSESSMENT.' });
        ensure(input.version === 'demo-v1', 'VALIDATION', 'Chỉ hỗ trợ phiên bản consent demo-v1.', { version: 'Chọn demo-v1.' });
        ensure(Array.isArray(input.scope) && input.scope.includes('ACCOUNT_BALANCE') && input.scope.includes('TRANSACTION_HISTORY') && input.scope.length === 2, 'VALIDATION', 'Phạm vi consent phải gồm số dư và lịch sử giao dịch demo.', { scope: 'Chọn ACCOUNT_BALANCE và TRANSACTION_HISTORY.' });
        ensure(typeof input.accepted === 'boolean', 'VALIDATION', 'accepted phải là boolean.', { accepted: 'Xác nhận hoặc từ chối consent.' });
        const recordedAt = nowIso();
        const consent = { id: slugId('consent'), userId: session.userId, purpose: input.purpose, scope: clone(input.scope), version: input.version, accepted: input.accepted, acceptedAt: input.accepted ? recordedAt : null, recordedAt };
        snapshot.bankConsents.unshift(consent);
        if (!input.accepted) {
          for (const link of snapshot.bankLinks.filter((item) => item.userId === session.userId && item.status === 'LINKED')) {
            link.status = 'UNLINKED'; link.isPrimary = false; link.unlinkedAt = recordedAt;
          }
        }
        audit(snapshot, session, null, input.accepted ? 'BANK_DATA_CONSENT_ACCEPTED' : 'BANK_DATA_CONSENT_DECLINED', consent.id);
        return clone(consent);
      });
      send(res, 201, ok(result)); return;
    }
    if (req.method === 'POST' && route === '/borrower/bank-accounts/link') {
      const input = await readJson(req);
      const result = await transact((snapshot) => {
        const session = currentSession(req, snapshot); requireBorrower(session);
        const consent = requireDemoConsent(snapshot, session.userId, input.consentId);
        const account = snapshot.demoBankAccounts.find((item) => item.id === input.accountId && item.userId === session.userId);
        ensure(account, 'NOT_FOUND', 'Không tìm thấy tài khoản demo trong phiên hiện tại.');
        ensure(account.status === 'ACTIVE', 'CONFLICT', 'Tài khoản demo không hoạt động.');
        for (const link of snapshot.bankLinks.filter((item) => item.userId === session.userId)) link.isPrimary = false;
        let link = snapshot.bankLinks.find((item) => item.userId === session.userId && item.accountId === account.id);
        if (link) Object.assign(link, { consentId: consent.id, status: 'LINKED', isPrimary: true, linkedAt: nowIso() });
        else { link = { userId: session.userId, accountId: account.id, consentId: consent.id, status: 'LINKED', isPrimary: true, linkedAt: nowIso() }; snapshot.bankLinks.push(link); }
        audit(snapshot, session, null, 'DEMO_BANK_ACCOUNT_LINKED', account.id);
        return { accountId: account.id, status: link.status, isPrimary: link.isPrimary, consentId: link.consentId, linkedAt: link.linkedAt };
      });
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'POST' && route === '/borrower/bank-accounts/unlink') {
      const input = await readJson(req);
      const result = await transact((snapshot) => {
        const session = currentSession(req, snapshot); requireBorrower(session);
        const link = snapshot.bankLinks.find((item) => item.userId === session.userId && item.accountId === input.accountId && item.status === 'LINKED');
        ensure(link, 'NOT_FOUND', 'Không tìm thấy tài khoản demo đã liên kết.');
        link.status = 'UNLINKED'; link.isPrimary = false; link.unlinkedAt = nowIso();
        audit(snapshot, session, null, 'DEMO_BANK_ACCOUNT_UNLINKED', link.accountId);
        return { accountId: link.accountId, status: link.status, unlinkedAt: link.unlinkedAt };
      });
      send(res, 200, ok(result)); return;
    }
    if (req.method === 'GET' && route === '/borrower/score') {
      const session = currentSession(req); requireBorrower(session);
      const score = state.borrowerAssessments[session.userId];
      send(res, 200, ok(score ? { fts: score.fts, readinessStatus: score.readinessStatus || 'INSUFFICIENT_DATA', recordedAt: score.recordedAt } : null)); return;
    }
    if (req.method === 'GET' && route === '/borrower/notifications') {
      const session = currentSession(req); requireBorrower(session);
      send(res, 200, ok(notificationsForSession(state, session))); return;
    }
    const outcomeMatch = route.match(/^\/borrower\/applications\/([^/]+)\/outcome$/);
    if (req.method === 'GET' && outcomeMatch) {
      const session = currentSession(req); requireBorrower(session);
      const app = findBorrowerApplication(state, session, decodeURIComponent(outcomeMatch[1]));
      const decision = state.adminDecisions.find((item) => item.applicationId === app.id) || null;
      const disbursement = state.disbursements.find((item) => item.applicationId === app.id) || null;
      const ledger = state.ledgerEntries.find((item) => item.applicationId === app.id) || null;
      const account = app.recipientBankAccountId && state.demoBankAccounts.find((item) => item.id === app.recipientBankAccountId && item.userId === session.userId);
      send(res, 200, ok({ applicationId: app.id, status: app.status, decision: clone(decision), disbursement: clone(disbursement), receipt: clone(ledger?.receipt || null), balanceVnd: account?.balanceVnd ?? null })); return;
    }
    if (req.method === 'GET' && route === '/borrower/assessment') {
      const session = currentSession(req); requireBorrower(session);
      send(res, 200, ok(clone(state.borrowerAssessments[session.userId] || null))); return;
    }
    if (req.method === 'GET' && route === '/borrower/applications') {
      const session = currentSession(req); requireBorrower(session);
      const apps = state.applications.filter((app) => app.borrowerUserId === session.userId).sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt)).map((app) => borrowerApplicationDto(state, app));
      send(res, 200, ok(apps)); return;
    }
    if (req.method === 'POST' && route === '/borrower/applications') {
      const input = await readJson(req);
      const result = await transact((snapshot) => submitApplication(snapshot, currentSession(req, snapshot), input));
      send(res, result.created ? 201 : 200, ok(result.data)); return;
    }
    const borrowerAppMatch = route.match(/^\/borrower\/applications\/([^/]+)$/);
    if (req.method === 'GET' && borrowerAppMatch) {
      const session = currentSession(req); requireBorrower(session);
      const app = state.applications.find((item) => item.id === decodeURIComponent(borrowerAppMatch[1]) && item.borrowerUserId === session.userId);
      ensure(app, 'NOT_FOUND', 'Không tìm thấy hồ sơ trong tài khoản hiện tại.');
      send(res, 200, ok(borrowerApplicationDto(state, app))); return;
    }
    fail('NOT_FOUND', 'Không tìm thấy endpoint.');
  } catch (error) {
    if (error instanceof ApiError) {
      send(res, statusFor[error.code] || 500, { ok: false, error: { code: error.code, message: error.message, ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}) } });
      return;
    }
    console.error('API request failed:', error);
    const storageError = error?.code === 'EACCES' || error?.code === 'ENOSPC' || error?.code === 'EROFS' || error?.syscall === 'rename' || error?.syscall === 'open';
    send(res, storageError ? 500 : 500, { ok: false, error: { code: storageError ? 'STORAGE_ERROR' : 'STORAGE_ERROR', message: storageError ? 'Không thể lưu dữ liệu demo.' : 'Lỗi nội bộ API demo.' } });
  }
}

await initialize();
const server = http.createServer((req, res) => { void dispatch(req, res); });
server.listen(PORT, '127.0.0.1', () => {
  console.log('FinTrust API listening at http://127.0.0.1:' + PORT + PREFIX);
  console.log('Snapshot: ' + SNAPSHOT_FILE);
});
