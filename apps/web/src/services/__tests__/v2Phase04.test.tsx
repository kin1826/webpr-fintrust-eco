import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompareProvider } from '../../context/CompareContext';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { AcceptInvitationPage } from '../../pages/auth/AcceptInvitationPage';
import { LenderMembersPanel } from '../../pages/portal/LenderMembersPanel';
import { LenderPackagesPanel } from '../../pages/portal/LenderPackagesPanel';
import { ComparePackagesPage } from '../../pages/public/ComparePackagesPage';
import { MarketplacePage } from '../../pages/public/MarketplacePage';
import { PackageDetailPage } from '../../pages/public/PackageDetailPage';
import { filterComparePackages } from '../../utils/compare';
import { estimateV2Payment } from '../../utils/v2Estimator';
import {
  resetFixtureAuthStorageForTest,
  v2AuthFixture,
} from '../v2AuthFixture';
import { v2HttpPhase04Client } from '../v2Phase04Client';
import {
  resetPhase04FixtureForTest,
  v2Phase04Fixture,
} from '../v2Phase04Fixture';
import { writeStoredAuthToken } from '../v2SessionCache';

function installMemoryStorages() {
  const createStore = () => {
    const map = new Map<string, string>();
    return {
      get length() {
        return map.size;
      },
      key: (index: number) => Array.from(map.keys())[index] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => {
        map.clear();
      },
    };
  };

  const ss = createStore();
  const ls = createStore();

  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: ss,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: ls,
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      sessionStorage: ss,
      localStorage: ls,
      location: { origin: 'http://localhost:5173', hostname: 'localhost' },
    },
  });
}

async function loginFixtureAs(email: string, password = 'fixture-password-123') {
  const res = await v2AuthFixture.login({ email, password });
  expect(res.ok).toBe(true);
  if (res.ok) {
    writeStoredAuthToken({
      token: res.data.token,
      expiresAt: res.data.expiresAt,
      userId: res.data.session.userId,
    });
    return res.data;
  }
  throw new Error('Fixture login failed');
}

describe('FinTrust v0.2 Phase 04 — End-to-End Fixture Flow & RBAC', () => {
  beforeEach(() => {
    installMemoryStorages();
    resetFixtureAuthStorageForTest();
    resetPhase04FixtureForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('runs full flow: Admin approves org -> Owner invites Manager & Staff -> publish package -> visible on public marketplace -> RBAC & cross-tenant blocked', async () => {
    // 1. Admin approves PENDING_VERIFICATION organization (org-ben-may)
    await loginFixtureAs('user-admin+demo@gmail.com');
    const orgsRes = await v2Phase04Fixture.listAdminOrganizations();
    expect(orgsRes.ok).toBe(true);
    const benMay = orgsRes.ok
      ? orgsRes.data.find((o) => o.status === 'PENDING_VERIFICATION')
      : undefined;
    expect(benMay).toBeDefined();

    const approveRes = await v2Phase04Fixture.decideOrganization(
      benMay!.id,
      'APPROVE',
      'Hồ sơ pháp lý hợp lệ cho Phase 04',
      'idem-approve-1',
    );
    expect(approveRes.ok).toBe(true);
    if (approveRes.ok) {
      expect(approveRes.data.status).toBe('ACTIVE');
    }

    // 2. Owner of Bến Mây logs in and invites a Manager and a Staff
    await loginFixtureAs('user-bm-owner+demo@gmail.com');
    const invManagerRes = await v2Phase04Fixture.inviteMember(
      { email: 'new.manager.bm@gmail.com', role: 'LENDER_MANAGER' },
      'idem-inv-mgr-1',
    );
    expect(invManagerRes.ok).toBe(true);
    const mgrToken = invManagerRes.ok ? invManagerRes.data.invitationToken : '';
    expect(mgrToken).toBeTruthy();

    const invStaffRes = await v2Phase04Fixture.inviteMember(
      { email: 'new.staff.bm@gmail.com', role: 'LENDER_STAFF' },
      'idem-inv-stf-1',
    );
    expect(invStaffRes.ok).toBe(true);
    const stfToken = invStaffRes.ok ? invStaffRes.data.invitationToken : '';
    expect(stfToken).toBeTruthy();

    // 3. Invited Manager accepts invitation and logs in
    const acceptMgr = await v2Phase04Fixture.acceptInvitation(
      {
        invitationToken: mgrToken!,
        credentials: {
          email: 'new.manager.bm@gmail.com',
          password: 'ManagerPassword123!',
        },
        displayName: 'Trần Quản Lý Mới',
      },
      'idem-acc-mgr-1',
    );
    expect(acceptMgr.ok).toBe(true);
    if (acceptMgr.ok) {
      expect(acceptMgr.data.role).toBe('LENDER_MANAGER');
      expect(acceptMgr.data.status).toBe('ACTIVE');
    }

    await loginFixtureAs('new.manager.bm@gmail.com', 'ManagerPassword123!');

    // Manager can list members but CANNOT invite (Owner only -> 403)
    const mgrList = await v2Phase04Fixture.listMembers();
    expect(mgrList.ok).toBe(true);
    const mgrInviteAttempt = await v2Phase04Fixture.inviteMember(
      { email: 'forbidden@gmail.com', role: 'LENDER_STAFF' },
      'idem-inv-forbid',
    );
    expect(mgrInviteAttempt.ok).toBe(false);
    if (!mgrInviteAttempt.ok) {
      expect(mgrInviteAttempt.error.code).toBe('FORBIDDEN');
    }

    // 4. Invited Staff accepts invitation, logs in, and is blocked 403 from staff list & package creation
    const acceptStf = await v2Phase04Fixture.acceptInvitation(
      {
        invitationToken: stfToken!,
        credentials: {
          email: 'new.staff.bm@gmail.com',
          password: 'StaffPassword123!',
        },
        displayName: 'Lê Nhân Viên Mới',
      },
      'idem-acc-stf-1',
    );
    expect(acceptStf.ok).toBe(true);
    const staffMemberId = acceptStf.ok ? acceptStf.data.id : '';

    await loginFixtureAs('new.staff.bm@gmail.com', 'StaffPassword123!');
    const stfListAttempt = await v2Phase04Fixture.listMembers();
    expect(stfListAttempt.ok).toBe(false);
    if (!stfListAttempt.ok) {
      expect(stfListAttempt.error.code).toBe('FORBIDDEN');
    }
    const stfCreatePkgAttempt = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        name: 'Gói không hợp lệ',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 50_000_000,
        minTermMonths: 6,
        maxTermMonths: 12,
        annualInterestPct: 12,
        repaymentMethod: 'AMORTIZED_FIXED',
      },
      'idem-stf-pkg',
    );
    expect(stfCreatePkgAttempt.ok).toBe(false);
    if (!stfCreatePkgAttempt.ok) {
      expect(stfCreatePkgAttempt.error.code).toBe('FORBIDDEN');
    }

    // 5. Manager creates a DRAFT package version -> MUST NOT appear on public marketplace
    await loginFixtureAs('new.manager.bm@gmail.com', 'ManagerPassword123!');
    const draftRes = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        name: 'Gói Vốn Lưu Động Bến Mây Q4',
        minAmountVnd: 30_000_000,
        maxAmountVnd: 250_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 10.8,
        repaymentMethod: 'EQUAL_PRINCIPAL',
      },
      'idem-draft-1',
    );
    expect(draftRes.ok).toBe(true);
    const draftVersionId = draftRes.ok ? draftRes.data.packageVersionId : '';
    expect(draftVersionId).toBeTruthy();

    const publicBefore = await v2Phase04Fixture.listPublicPackages({
      q: 'Bến Mây Q4',
    });
    expect(publicBefore.ok).toBe(true);
    if (publicBefore.ok) {
      expect(publicBefore.data).toHaveLength(0);
    }

    // 6. Cross-tenant Owner (Mộc Ánh) CANNOT publish Bến Mây's draft or revoke Bến Mây's member
    await loginFixtureAs('user-ma-owner+demo@gmail.com');
    const crossPublish = await v2Phase04Fixture.publishPackageVersion(
      draftVersionId,
      'idem-cross-pub',
    );
    expect(crossPublish.ok).toBe(false);
    if (!crossPublish.ok) {
      expect(crossPublish.error.code).toBe('NOT_FOUND');
    }

    const crossRevoke = await v2Phase04Fixture.updateMember(
      staffMemberId,
      { status: 'REVOKED' },
      'idem-cross-rev',
    );
    expect(crossRevoke.ok).toBe(false);
    if (!crossRevoke.ok) {
      expect(crossRevoke.error.code).toBe('NOT_FOUND');
    }

    // 7. Manager of Bến Mây publishes the draft -> immediately visible on Public Marketplace with matching ID/version
    await loginFixtureAs('new.manager.bm@gmail.com', 'ManagerPassword123!');
    const publishRes = await v2Phase04Fixture.publishPackageVersion(
      draftVersionId,
      'idem-pub-1',
    );
    expect(publishRes.ok).toBe(true);
    const publishedPkg = publishRes.ok ? publishRes.data : null;
    expect(publishedPkg).not.toBeNull();
    expect(publishedPkg!.packageVersionId).toBe(draftVersionId);

    const publicDetail = await v2Phase04Fixture.getPublicPackage(
      publishedPkg!.id,
    );
    expect(publicDetail.ok).toBe(true);
    if (publicDetail.ok) {
      expect(publicDetail.data.id).toBe(publishedPkg!.id);
      expect(publicDetail.data.packageVersionId).toBe(draftVersionId);
      expect(publicDetail.data.annualInterestPct).toBe(10.8);
      expect(publicDetail.data.repaymentMethod).toBe('EQUAL_PRINCIPAL');
    }

    // 8. Owner of Bến Mây revokes Staff -> Staff membership becomes REVOKED
    await loginFixtureAs('user-bm-owner+demo@gmail.com');
    const revokeRes = await v2Phase04Fixture.updateMember(
      staffMemberId,
      { status: 'REVOKED' },
      'idem-rev-1',
    );
    expect(revokeRes.ok).toBe(true);
    if (revokeRes.ok) {
      expect(revokeRes.data.status).toBe('REVOKED');
    }
  });

  it('persists DRAFT package versions across logout and re-login and supersedes prior PUBLISHED versions on new publish', async () => {
    await loginFixtureAs('user-hd-owner+demo@gmail.com');

    // Create a DRAFT version
    const draftRes = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        name: 'Gói Dự Thảo Xuyên Phiên',
        minAmountVnd: 20_000_000,
        maxAmountVnd: 150_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 11.2,
        repaymentMethod: 'AMORTIZED_FIXED',
      },
      'idem-persist-draft-1',
    );
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;
    expect(draftRes.data.status).toBe('DRAFT');
    expect(draftRes.data.versionNumber).toBe(1);

    // Owner logs out and logs back in (new session token)
    await v2AuthFixture.logout();
    await loginFixtureAs('user-hd-owner+demo@gmail.com');

    const listedAfterRelogin = await v2Phase04Fixture.listPackageVersions();
    expect(listedAfterRelogin.ok).toBe(true);
    if (!listedAfterRelogin.ok) return;
    const foundDraft = listedAfterRelogin.data.find(
      (v) => v.packageVersionId === draftRes.data.packageVersionId,
    );
    expect(foundDraft).toBeDefined();
    expect(foundDraft?.status).toBe('DRAFT');
    expect(foundDraft?.name).toBe('Gói Dự Thảo Xuyên Phiên');

    // Publish v1, then create & publish v2 -> v1 becomes SUPERSEDED
    const pub1 = await v2Phase04Fixture.publishPackageVersion(
      draftRes.data.packageVersionId,
      'idem-pub-v1',
    );
    expect(pub1.ok).toBe(true);

    const draft2 = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: draftRes.data.id,
        name: 'Gói Dự Thảo Xuyên Phiên v2',
        minAmountVnd: 25_000_000,
        maxAmountVnd: 180_000_000,
        minTermMonths: 6,
        maxTermMonths: 36,
        annualInterestPct: 10.9,
        repaymentMethod: 'EQUAL_PRINCIPAL',
      },
      'idem-persist-draft-2',
    );
    expect(draft2.ok).toBe(true);
    if (!draft2.ok) return;
    expect(draft2.data.versionNumber).toBe(2);

    const pub2 = await v2Phase04Fixture.publishPackageVersion(
      draft2.data.packageVersionId,
      'idem-pub-v2',
    );
    expect(pub2.ok).toBe(true);

    const finalVersions = await v2Phase04Fixture.listPackageVersions();
    expect(finalVersions.ok).toBe(true);
    if (!finalVersions.ok) return;
    const v1 = finalVersions.data.find(
      (v) => v.packageVersionId === draftRes.data.packageVersionId,
    );
    const v2 = finalVersions.data.find(
      (v) => v.packageVersionId === draft2.data.packageVersionId,
    );
    expect(v1?.status).toBe('SUPERSEDED');
    expect(v2?.status).toBe('PUBLISHED');
  });

  it('compares two published v2 packages with exact ID, version, rate, and term while pruning hidden draft IDs', async () => {
    const publicRes = await v2Phase04Fixture.listPublicPackages({
      sort: 'RATE_ASC',
    });
    expect(publicRes.ok).toBe(true);
    if (!publicRes.ok) return;

    const hdId = '338324da-1140-5df7-90bb-cd6813217676';
    const maId = '0bc3a5d1-f9f9-5abf-add7-0880ed97bc25';
    const hiddenDraftId = '1a12f288-2f20-5abc-a1b7-21481fedcbe4';

    const { valid, removedIds } = filterComparePackages(
      [hdId, maId, hiddenDraftId],
      publicRes.data,
    );
    expect(removedIds).toEqual([hiddenDraftId]);
    expect(valid).toHaveLength(2);
    expect(valid[0]).toMatchObject({
      id: hdId,
      packageVersionId: '8ff64106-220d-5552-a3fe-007319c0edda',
      annualInterestPct: 12,
      minTermMonths: 6,
      maxTermMonths: 24,
      repaymentMethod: 'EQUAL_PRINCIPAL',
    });
    expect(valid[1]).toMatchObject({
      id: maId,
      packageVersionId: '2463f3b9-cdc9-58a3-96cb-af1a3f8ad4cc',
      annualInterestPct: 13.5,
      minTermMonths: 6,
      maxTermMonths: 36,
      repaymentMethod: 'AMORTIZED_FIXED',
    });
  });
});

describe('FinTrust v0.2 Phase 04 — HTTP Contract Client (v2HttpPhase04Client)', () => {
  beforeEach(() => {
    installMemoryStorages();
    writeStoredAuthToken({
      token: 'bearer-test-token',
      expiresAt: '2099-01-01T00:00:00Z',
      userId: 'test-user',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends exact Phase 04 HTTP methods, paths, Idempotency-Key and auth headers', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, data: {} }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    await v2HttpPhase04Client.lender.listMembers();
    await v2HttpPhase04Client.lender.inviteMember(
      { email: '  User@Gmail.com ', role: 'LENDER_STAFF' },
      'idem-k1',
    );
    await v2HttpPhase04Client.invitations.accept(
      {
        invitationToken: 'tok-123',
        credentials: { email: 'User@Gmail.com', password: 'Password123!' },
        displayName: 'Test Staff',
      },
      'idem-k2',
    );
    await v2HttpPhase04Client.lender.updateMember(
      'mem-1',
      { status: 'REVOKED' },
      'idem-k3',
    );
    await v2HttpPhase04Client.lender.listPackageVersions();
    await v2HttpPhase04Client.lender.createPackageVersion(
      {
        packageId: null,
        name: 'Gói Chuẩn',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 100_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 12.5,
        repaymentMethod: 'AMORTIZED_FIXED',
      },
      'idem-k4',
    );
    await v2HttpPhase04Client.lender.publishPackageVersion('ver-1', 'idem-k5');
    await v2HttpPhase04Client.public.getPackage('pkg-1');

    expect(fetchMock).toHaveBeenCalledTimes(8);

    const headerAt = (callIdx: number, name: string) =>
      (fetchMock.mock.calls[callIdx][1].headers as Headers).get(name);

    // 1. GET /lender/members
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/lender/members');
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
    expect(headerAt(0, 'Authorization')).toBe('Bearer bearer-test-token');

    // 2. POST /lender/invitations
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v2/lender/invitations');
    expect(headerAt(1, 'Idempotency-Key')).toBe('idem-k1');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      email: 'user@gmail.com',
      role: 'LENDER_STAFF',
    });

    // 3. POST /lender/invitations/accept (public: NO Authorization header)
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v2/lender/invitations/accept');
    expect(headerAt(2, 'Authorization')).toBeNull();
    expect(headerAt(2, 'Idempotency-Key')).toBe('idem-k2');

    // 4. PATCH /lender/members/mem-1
    expect(fetchMock.mock.calls[3][0]).toBe('/api/v2/lender/members/mem-1');
    expect(fetchMock.mock.calls[3][1].method).toBe('PATCH');
    expect(headerAt(3, 'Idempotency-Key')).toBe('idem-k3');

    // 5. GET /lender/package-versions (server-backed list across sessions)
    expect(fetchMock.mock.calls[4][0]).toBe('/api/v2/lender/package-versions');
    expect(fetchMock.mock.calls[4][1].method).toBe('GET');
    expect(headerAt(4, 'Authorization')).toBe('Bearer bearer-test-token');

    // 6. POST /lender/package-versions
    expect(fetchMock.mock.calls[5][0]).toBe('/api/v2/lender/package-versions');
    expect(JSON.parse(fetchMock.mock.calls[5][1].body).annualInterestPct).toBe(
      12.5,
    );

    // 7. POST /lender/package-versions/ver-1/publish
    expect(fetchMock.mock.calls[6][0]).toBe(
      '/api/v2/lender/package-versions/ver-1/publish',
    );

    // 8. GET /public/packages/pkg-1 (public: NO Authorization header)
    expect(fetchMock.mock.calls[7][0]).toBe('/api/v2/public/packages/pkg-1');
    expect(headerAt(7, 'Authorization')).toBeNull();
  });

  it('reads persisted DRAFT from GET /api/v2/lender/package-versions in a fresh browser session (cleared sessionStorage)', async () => {
    const serverDraft = {
      id: '20000000-0000-4000-8000-000000000001',
      organizationId: '10000000-0000-4000-8000-000000000001',
      organizationName: 'Tổ chức Demo',
      packageVersionId: '30000000-0000-4000-8000-000000000002',
      name: 'Gói Demo Linh Hoạt',
      minAmountVnd: 10_000_000,
      maxAmountVnd: 50_000_000,
      minTermMonths: 6,
      maxTermMonths: 24,
      annualInterestPct: 12.5,
      repaymentMethod: 'AMORTIZED_FIXED',
      versionNumber: 1,
      status: 'DRAFT',
    };

    // Simulate a completely separate browser session: empty sessionStorage, only fresh login token
    installMemoryStorages();
    writeStoredAuthToken({
      token: 'fresh-browser-session-token',
      expiresAt: '2099-01-01T00:00:00Z',
      userId: 'owner-user-1',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, data: [serverDraft] }),
      }),
    );

    const res = await v2HttpPhase04Client.lender.listPackageVersions();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toHaveLength(1);
      expect(res.data[0].packageVersionId).toBe(serverDraft.packageVersionId);
      expect(res.data[0].status).toBe('DRAFT');
    }
  });

  it('does NOT silently fall back to v1 when /api/v2/public/packages returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({
          ok: false,
          error: { code: 'NOT_FOUND', message: 'Route not found' },
        }),
      }),
    );

    const res = await v2HttpPhase04Client.public.listPackages();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('NOT_FOUND');
    }
  });
});

describe('FinTrust v0.2 Local Payment Estimator', () => {
  const basePkg = {
    minAmountVnd: 10_000_000,
    maxAmountVnd: 200_000_000,
    minTermMonths: 6,
    maxTermMonths: 36,
    annualInterestPct: 12,
  };

  it('calculates AMORTIZED_FIXED with equal first and last month payment', () => {
    const res = estimateV2Payment(
      { ...basePkg, repaymentMethod: 'AMORTIZED_FIXED' },
      120_000_000,
      12,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.firstMonthVnd).toBe(res.data.lastMonthVnd);
      expect(res.data.firstMonthVnd).toBeGreaterThan(10_000_000);
      expect(res.data.totalPaidVnd).toBeGreaterThan(120_000_000);
    }
  });

  it('calculates EQUAL_PRINCIPAL with decreasing monthly payment', () => {
    const res = estimateV2Payment(
      { ...basePkg, repaymentMethod: 'EQUAL_PRINCIPAL' },
      120_000_000,
      12,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      // Month 1: 10M principal + 1.2M interest = 11.2M
      expect(res.data.firstMonthVnd).toBe(11_200_000);
      // Month 12: 10M principal + 0.1M interest = 10.1M
      expect(res.data.lastMonthVnd).toBe(10_100_000);
      expect(res.data.totalInterestVnd).toBe(7_800_000);
    }
  });

  it('validates out-of-range amount and non-integer term', () => {
    const res = estimateV2Payment(
      { ...basePkg, repaymentMethod: 'AMORTIZED_FIXED' },
      5_000_000,
      12.5,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fieldErrors.amountVnd).toBeTruthy();
      expect(res.fieldErrors.termMonths).toBeTruthy();
    }
  });
});

describe('FinTrust v0.2 Phase 04 — SSR Smoke Checks', () => {
  beforeEach(() => {
    installMemoryStorages();
  });

  it('renders AcceptInvitationPage with two independent accessible PasswordInput toggles', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/invitations/accept?token=demo-tok']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <AcceptInvitationPage />
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('Nhận lời mời tham gia tổ chức');
    expect(html).toContain('Hiện mật khẩu mới');
    expect(html).toContain('Hiện mật khẩu xác nhận');
  });

  it('renders LenderMembersPanel, LenderPackagesPanel, MarketplacePage, and PackageDetailPage cleanly', () => {
    const wrap = (node: React.ReactNode, path = '/') =>
      renderToStaticMarkup(
        <MemoryRouter initialEntries={[path]}>
          <ToastProvider>
            <SessionProvider>
              <CompareProvider>{node}</CompareProvider>
            </SessionProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

    expect(wrap(<LenderMembersPanel />)).toContain('Thành viên hiện có');
    expect(wrap(<LenderPackagesPanel />)).toContain('Tạo bản nháp gói vay mới');
    expect(wrap(<MarketplacePage />, '/loans')).toContain(
      'Thị trường gói vay công khai',
    );
    expect(wrap(<ComparePackagesPage />, '/loans/compare')).toContain(
      'So sánh gói vay công khai',
    );
    expect(
      wrap(
        <Routes>
          <Route path="/loans/:packageId" element={<PackageDetailPage />} />
        </Routes>,
        '/loans/pkg-test',
      ),
    ).toContain('Quay lại danh sách gói vay');
  });
});
