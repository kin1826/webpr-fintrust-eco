import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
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

const makeTerms = (minAmountVnd, maxAmountVnd, annualRateBps, minTermMonths, maxTermMonths, minFhs = null, conditions = ['Dữ liệu mô phỏng, không phải cam kết cấp vốn.']) => ({
  minAmountVnd, maxAmountVnd, annualRateBps, minTermMonths, maxTermMonths, minFhs,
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
    { id: 'assessment-001', applicationId: 'app-demo-001', fhs: 720, checks: [{ label: 'Lịch sử thanh toán mô phỏng', outcome: 'PASS', detail: 'Không ghi nhận khoản quá hạn trong dữ liệu demo.' }, { label: 'Thông tin hồ sơ', outcome: 'UNKNOWN', detail: 'Cần kiểm tra thủ công trong kịch bản demo.' }], mockInsight: 'Hồ sơ mô phỏng có một số tiêu chí đạt; cần nhân viên xem xét.', recordedAt: now },
    { id: 'assessment-002', applicationId: 'app-demo-002', fhs: 430, checks: [{ label: 'Khả năng trả nợ mô phỏng', outcome: 'FAIL', detail: 'Chỉ là kết quả giả lập, không phải quyết định tín dụng.' }], mockInsight: 'Một số tiêu chí cần quản lý xem xét.', recordedAt: now },
    { id: 'assessment-003', applicationId: 'app-demo-003', fhs: null, checks: [{ label: 'Dữ liệu đánh giá', outcome: 'UNKNOWN', detail: 'Chưa có dữ liệu đánh giá.' }], mockInsight: 'Chưa có kết quả mô phỏng.', recordedAt: now }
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
    schemaVersion: 1,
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
      'user-borrower-1': { fhs: 720, mockInsight: 'Hồ sơ demo có lịch sử thanh toán mô phỏng ổn định.', recordedAt: now },
      'user-borrower-2': { fhs: null, mockInsight: 'Chưa có đánh giá mô phỏng cho tài khoản này.', recordedAt: now }
    }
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
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.users) || !Array.isArray(parsed.packages)) throw new Error('Unsupported snapshot schema');
    state = parsed;
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Snapshot invalid; restoring seed:', error.message);
    state = seedState();
    try { await writeSnapshot(state); } catch (writeError) { console.error('Could not persist seed:', writeError.message); }
  }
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
function audit(snapshot, session, orgId, action, targetId) {
  snapshot.auditLogs.unshift({ id: slugId('audit'), orgId, actorId: session.userId, action, targetId, createdAt: nowIso() });
}
function orgOf(snapshot, orgId) { return byId(snapshot.organizations, orgId); }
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
  if (terms?.minFhs !== null && terms?.minFhs !== undefined && (!Number.isInteger(terms.minFhs) || terms.minFhs < 0 || terms.minFhs > 1000)) errors.minFhs = 'FHS phải là số nguyên từ 0 đến 1000 hoặc để trống.';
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
  return { ...clone(app), packageName: byId(snapshot.packages, app.packageId)?.name };
}
function clearMemberAssignments(snapshot, session, orgId, userId) {
  for (const app of snapshot.applications) {
    if (app.orgId === orgId && app.assigneeUserId === userId) {
      app.assigneeUserId = null;
      audit(snapshot, session, orgId, 'APPLICATION_UNASSIGNED', app.id);
    }
  }
}
function lenderOperation(snapshot, session, operation, input) {
  const activeOrganizationOperations = [
    'listStaff', 'invite', 'acceptDemoInvitation', 'setMemberRole', 'revokeMember', 'listLoans', 'listNotifications'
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
        repayments: snapshot.repayments.filter((repayment) => repayment.loanId === loan.id).map(clone)
      }));
  }
  if (operation === 'listNotifications') {
    return snapshot.notifications
      .filter((notification) => notification.userId === session.userId && notification.orgId === org.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id))
      .map(clone);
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
  const operations = ['listOrganizations', 'getOrganization', 'changeOrganizationStatus', 'listPackages', 'listMembers', 'listTransactions', 'listAuditLogs'];
  ensure(operations.includes(operation), 'NOT_FOUND', 'Không có operation admin này.');
  requireAdmin(session);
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
  const borrower = byId(snapshot.users, session.userId);
  const app = {
    id: slugId('app'), orgId: pkg.orgId, packageId: pkg.id, borrowerUserId: session.userId, borrowerLabel: borrower.displayName,
    requestedAmountVnd: input.amountVnd, termMonths: input.termMonths, termsSnapshot: clone(pkg.terms), assigneeUserId: null,
    status: 'SUBMITTED', workProgress: 'NEW', submittedAt: nowIso()
  };
  snapshot.applications.unshift(app);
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
      const writes = ['submitOrganization', 'createPackage', 'updatePackage', 'changePackageStatus', 'assignApplication', 'updateProgress', 'invite', 'acceptDemoInvitation', 'setMemberRole', 'revokeMember'];
      const result = writes.includes(operation)
        ? await transact((snapshot) => lenderOperation(snapshot, currentSession(req, snapshot), operation, input))
        : lenderOperation(state, currentSession(req), operation, input);
      send(res, 200, ok(result)); return;
    }
    const adminMatch = route.match(/^\/admin\/([^/]+)$/);
    if (req.method === 'POST' && adminMatch) {
      const operation = decodeURIComponent(adminMatch[1]);
      const input = await readJson(req);
      const session = currentSession(req);
      const writes = ['changeOrganizationStatus'];
      const result = writes.includes(operation)
        ? await transact((snapshot) => adminOperation(snapshot, session, operation, input))
        : adminOperation(state, session, operation, input);
      send(res, 200, ok(result)); return;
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
      const session = currentSession(req); requireBorrower(session);
      const result = await transact((snapshot) => submitApplication(snapshot, session, input));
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
