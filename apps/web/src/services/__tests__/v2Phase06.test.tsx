import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportPdfPanel } from '../../components/ReportPdfPanel';
import { LoanApplicationPdfAction } from '../../components/LoanApplicationPdfAction';
import { CompareProvider } from '../../context/CompareContext';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { AdminApplicationsPanel } from '../../pages/portal/AdminApplicationsPanel';
import { LenderApplicationsPanel } from '../../pages/portal/LenderApplicationsPanel';
import { V2InboxPanel } from '../../pages/portal/V2InboxPanel';
import {
  resetFixtureAuthStorageForTest,
  v2AuthFixture,
} from '../v2AuthFixture';
import { resetPhase04FixtureForTest } from '../v2Phase04Fixture';
import { v2HttpPhase06Client } from '../v2Phase06Client';
import {
  FIXTURE_LENDING_DEMO_IDS,
  FIXTURE_P06_APP_IDS,
  resetPhase06FixtureForTest,
  setSimulatedPdfErrorCountForTest,
  v2Phase06Fixture,
} from '../v2Phase06Fixture';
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

describe('FinTrust v0.2 Phase 06 (fintrust-v0.2-phase06.1) — Fixture Flow', () => {
  beforeEach(() => {
    installMemoryStorages();
    resetFixtureAuthStorageForTest();
    resetPhase04FixtureForTest();
    resetPhase06FixtureForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads PDF via pdfPath, handles load error + retry, and downloads exact same version bytes', async () => {
    await loginFixtureAs('user-admin+demo@gmail.com');
    const appId = FIXTURE_P06_APP_IDS.hdWaitingAssigned;

    const repRes = await v2Phase06Fixture.getApplicationReport('admin', appId);
    expect(repRes.ok).toBe(true);
    if (!repRes.ok) return;
    expect(repRes.data.pdfPath).toBe(
      `/api/v2/admin/applications/${appId}/report/versions/${repRes.data.pdfVersionId}/pdf`,
    );
    expect(repRes.data.viewedAt).toBeNull();

    // 1. Transient PDF error -> fails cleanly
    setSimulatedPdfErrorCountForTest(1);
    const failedPdf = await v2Phase06Fixture.fetchReportPdfByPath(
      repRes.data.pdfPath,
    );
    expect(failedPdf.ok).toBe(false);
    if (!failedPdf.ok) {
      expect(failedPdf.error.code).toBe('TEMPORARILY_UNAVAILABLE');
    }

    // 2. Retry inline preview + attachment download return matching PDF bytes
    const previewPdf = await v2Phase06Fixture.fetchReportPdfByPath(
      repRes.data.pdfPath,
      { download: false },
    );
    const downloadPdf = await v2Phase06Fixture.fetchReportPdfByPath(
      repRes.data.pdfPath,
      { download: true },
    );
    expect(previewPdf.ok).toBe(true);
    expect(downloadPdf.ok).toBe(true);
    if (!previewPdf.ok || !downloadPdf.ok) return;

    const previewText = await previewPdf.data.blob.text();
    const downloadText = await downloadPdf.data.blob.text();
    expect(previewText.startsWith('%PDF-1.4')).toBe(true);
    expect(previewText).toBe(downloadText);
    expect(previewText).toContain(appId);
    expect(previewPdf.data.pdfVersionId).toBe(repRes.data.pdfVersionId);
  });

  it('downloads the separate loan application PDF with the same application ID and scope access', async () => {
    const appId = FIXTURE_P06_APP_IDS.hdWaitingAssigned;

    await loginFixtureAs('user-admin+demo@gmail.com');
    const adminPdf = await v2Phase06Fixture.fetchLoanApplicationPdf(
      'admin',
      appId,
    );
    expect(adminPdf.ok).toBe(true);
    if (!adminPdf.ok) return;
    expect(adminPdf.data.filename).toBe(
      `fintrust-loan-application-${appId}.pdf`,
    );
    expect(await adminPdf.data.blob.text()).toContain(appId);
    expect(await adminPdf.data.blob.text()).toContain('HO SO DE NGHI VAY');

    await loginFixtureAs('user-hd-owner+demo@gmail.com');
    const lenderPdf = await v2Phase06Fixture.fetchLoanApplicationPdf(
      'lender',
      FIXTURE_LENDING_DEMO_IDS.manualStaffHandedOff,
    );
    expect(lenderPdf.ok).toBe(true);

    const preHandoffPdf = await v2Phase06Fixture.fetchLoanApplicationPdf(
      'lender',
      appId,
    );
    expect(preHandoffPdf.ok).toBe(false);
    if (!preHandoffPdf.ok) expect(preHandoffPdf.error.code).toBe('NOT_FOUND');

    const crossTenantPdf = await v2Phase06Fixture.fetchLoanApplicationPdf(
      'lender',
      FIXTURE_P06_APP_IDS.maWaitingOtherTenant,
    );
    expect(crossTenantPdf.ok).toBe(false);
    if (!crossTenantPdf.ok) expect(crossTenantPdf.error.code).toBe('NOT_FOUND');

    const legacyPdf = await v2Phase06Fixture.fetchLoanApplicationPdf(
      'admin',
      'missing-legacy-application',
    );
    expect(legacyPdf.ok).toBe(false);
    if (!legacyPdf.ok) expect(legacyPdf.error.code).toBe('NOT_FOUND');
  });

  it('enforces REPORT_VIEW_REQUIRED, per-actor viewedAt, APPROVE/DECLINE, and Admin detail access after leaving queue', async () => {
    const appApproveId = FIXTURE_P06_APP_IDS.hdWaitingAssigned;
    const appDeclineId = FIXTURE_P06_APP_IDS.hdWaitingUnassigned;

    // Lender Owner views & confirms -> must NOT unlock Admin
    await loginFixtureAs('user-hd-owner+demo@gmail.com');
    const lenderRep = await v2Phase06Fixture.getApplicationReport(
      'lender',
      appApproveId,
    );
    expect(lenderRep.ok).toBe(true);
    if (!lenderRep.ok) return;
    const lenderAck = await v2Phase06Fixture.markReportVersionViewed(
      'lender',
      appApproveId,
      lenderRep.data.pdfVersionId,
    );
    expect(lenderAck.ok).toBe(true);

    // Admin logs in -> viewedAt is still null
    await loginFixtureAs('user-admin+demo@gmail.com');
    const adminRepBefore = await v2Phase06Fixture.getApplicationReport(
      'admin',
      appApproveId,
    );
    expect(adminRepBefore.ok).toBe(true);
    if (!adminRepBefore.ok) return;
    expect(adminRepBefore.data.viewedAt).toBeNull();

    // Admin decision blocked with REPORT_VIEW_REQUIRED before viewing
    const blockedApprove = await v2Phase06Fixture.submitAdminDecision(
      appApproveId,
      {
        decision: 'APPROVE',
        reason: 'Cố duyệt khi chưa xem báo cáo',
        reportVersionId: adminRepBefore.data.pdfVersionId,
      },
      'idem-admin-block-1',
    );
    expect(blockedApprove.ok).toBe(false);
    if (!blockedApprove.ok) {
      expect(blockedApprove.error.code).toBe('REPORT_VIEW_REQUIRED');
    }

    // Admin marks viewed -> APPROVE succeeds and app leaves review queue
    const adminAck = await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      appApproveId,
      adminRepBefore.data.pdfVersionId,
    );
    expect(adminAck.ok).toBe(true);
    if (!adminAck.ok) return;
    expect(adminAck.data.viewedAt).toBeTruthy();

    const approveRes = await v2Phase06Fixture.submitAdminDecision(
      appApproveId,
      {
        decision: 'APPROVE',
        reason: 'Đã xem PDF v1, đủ điều kiện chuyển ngân hàng',
        reportVersionId: adminRepBefore.data.pdfVersionId,
      },
      'idem-admin-approve-1',
    );
    expect(approveRes.ok).toBe(true);
    if (approveRes.ok) {
      expect(approveRes.data.status).toBe('PENDING_BANK_CONFIRMATION');
    }

    // App left /admin/review-queue, but GET /admin/applications/:id still opens it (for inbox links!)
    const queueAfter = await v2Phase06Fixture.listAdminReviewQueue();
    expect(queueAfter.ok).toBe(true);
    if (queueAfter.ok) {
      expect(queueAfter.data.some((a) => a.id === appApproveId)).toBe(false);
    }
    const detailAfterLeavingQueue =
      await v2Phase06Fixture.getAdminApplication(appApproveId);
    expect(detailAfterLeavingQueue.ok).toBe(true);
    if (detailAfterLeavingQueue.ok) {
      expect(detailAfterLeavingQueue.data.status).toBe(
        'PENDING_BANK_CONFIRMATION',
      );
    }

    // Branch 2: DECLINE after marking viewed
    const rep2 = await v2Phase06Fixture.getApplicationReport(
      'admin',
      appDeclineId,
    );
    expect(rep2.ok).toBe(true);
    if (!rep2.ok) return;
    await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      appDeclineId,
      rep2.data.pdfVersionId,
    );
    const declineRes = await v2Phase06Fixture.submitAdminDecision(
      appDeclineId,
      {
        decision: 'DECLINE',
        reason: 'Dòng tiền mô phỏng chưa đạt ngưỡng kỳ hạn 24 tháng',
        reportVersionId: rep2.data.pdfVersionId,
      },
      'idem-admin-decline-1',
    );
    expect(declineRes.ok).toBe(true);
    if (declineRes.ok) {
      expect(declineRes.data.status).toBe('FINTRUST_DECLINED');
    }
  });

  it('returns REPORT_VERSION_STALE when a new PDF version is issued and requires re-viewing v2', async () => {
    await loginFixtureAs('user-admin+demo@gmail.com');
    const appId = FIXTURE_P06_APP_IDS.maWaitingOtherTenant;

    const repV1 = await v2Phase06Fixture.getApplicationReport('admin', appId);
    expect(repV1.ok).toBe(true);
    if (!repV1.ok) return;
    expect(repV1.data.pdfVersion).toBe(1);

    await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      appId,
      repV1.data.pdfVersionId,
    );

    // Issue new PDF version v2
    const repV2Res = await v2Phase06Fixture.issueNewReportVersion(
      appId,
      'idem-issue-v2',
    );
    expect(repV2Res.ok).toBe(true);
    if (!repV2Res.ok) return;
    expect(repV2Res.data.pdfVersion).toBe(2);
    expect(repV2Res.data.viewedAt).toBeNull();

    // Decision with stale v1 versionId returns REPORT_VERSION_STALE
    const staleDec = await v2Phase06Fixture.submitAdminDecision(
      appId,
      {
        decision: 'APPROVE',
        reason: 'Duyệt bằng bản cũ v1',
        reportVersionId: repV1.data.pdfVersionId,
      },
      'idem-stale-dec',
    );
    expect(staleDec.ok).toBe(false);
    if (!staleDec.ok) {
      expect(staleDec.error.code).toBe('REPORT_VERSION_STALE');
    }

    // Confirming stale v1 returns REPORT_VERSION_STALE
    const staleView = await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      appId,
      repV1.data.pdfVersionId,
    );
    expect(staleView.ok).toBe(false);
    if (!staleView.ok) {
      expect(staleView.error.code).toBe('REPORT_VERSION_STALE');
    }

    // Confirm v2 -> APPROVE succeeds
    const ackV2 = await v2Phase06Fixture.markReportVersionViewed(
      'admin',
      appId,
      repV2Res.data.pdfVersionId,
    );
    expect(ackV2.ok).toBe(true);

    const approveV2 = await v2Phase06Fixture.submitAdminDecision(
      appId,
      {
        decision: 'APPROVE',
        reason: 'Đã xem lại PDF phiên bản v2 và duyệt',
        reportVersionId: repV2Res.data.pdfVersionId,
      },
      'idem-v2-dec',
    );
    expect(approveV2.ok).toBe(true);
  });

  it('enforces tenant isolation, Staff assignment scope & reduced Staff report metadata', async () => {
    await loginFixtureAs('user-hd-owner+demo@gmail.com');
    const crossTenantApp = await v2Phase06Fixture.getLenderApplication(
      FIXTURE_P06_APP_IDS.maWaitingOtherTenant,
    );
    expect(crossTenantApp.ok).toBe(false);
    if (!crossTenantApp.ok) {
      expect(crossTenantApp.error.code).toBe('NOT_FOUND');
    }

    // Staff sees assigned app only, gets reduced report metadata (score: null)
    await loginFixtureAs('user-hd-staff+demo@gmail.com');
    const staffRep = await v2Phase06Fixture.getApplicationReport(
      'lender',
      FIXTURE_P06_APP_IDS.hdWaitingAssigned,
    );
    expect(staffRep.ok).toBe(true);
    if (staffRep.ok) {
      expect(staffRep.data.score).toBeNull();
    }

    const staffUnassigned = await v2Phase06Fixture.getLenderApplication(
      FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
    );
    expect(staffUnassigned.ok).toBe(false);
    if (!staffUnassigned.ok) {
      expect(staffUnassigned.error.code).toBe('NOT_FOUND');
    }

    // Manager assigns hd-002 to HD Staff -> Staff can now access it
    await loginFixtureAs('user-hd-manager+demo@gmail.com');
    const assignRes = await v2Phase06Fixture.assignLenderApplication(
      FIXTURE_P06_APP_IDS.hdWaitingUnassigned,
      '30207c86-9e6c-53b4-a8e5-134209517589',
    );
    expect(assignRes.ok).toBe(true);

    await loginFixtureAs('user-hd-staff+demo@gmail.com');
    const staffListAfter = await v2Phase06Fixture.listLenderApplications();
    expect(staffListAfter.ok).toBe(true);
    if (staffListAfter.ok) {
      expect(staffListAfter.data).toHaveLength(2);
    }
  });
});

describe('FinTrust v0.2 Phase 06 — HTTP Contract Client (fintrust-v0.2-phase06.1)', () => {
  beforeEach(() => {
    installMemoryStorages();
    writeStoredAuthToken({
      token: 'phase06-bearer-token',
      expiresAt: '2099-01-01T00:00:00Z',
      userId: 'admin-1',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls exact fintrust-v0.2-phase06.1 paths: GET /admin/applications/:id, pdfPath, pdfPath?download=true, PUT .../viewed, POST .../decision with reportVersionId', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/pdf')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'content-type': 'application/pdf',
            'content-disposition': url.includes('download=true')
              ? 'attachment; filename="fintrust-report-app1-v1.pdf"'
              : 'inline; filename="fintrust-report-app1-v1.pdf"',
          }),
          blob: async () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, data: {} }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const pdfPath = '/api/v2/admin/applications/app-1/report/versions/ver-1/pdf';
    await v2HttpPhase06Client.admin.getApplication('app-1');
    await v2HttpPhase06Client.reports.fetchPdfByPath(pdfPath, {
      download: false,
      pdfVersionId: 'ver-1',
      pdfVersion: 1,
    });
    await v2HttpPhase06Client.reports.fetchPdfByPath(pdfPath, {
      download: true,
      pdfVersionId: 'ver-1',
      pdfVersion: 1,
    });
    await v2HttpPhase06Client.reports.markViewed('admin', 'app-1', 'ver-1');
    await v2HttpPhase06Client.admin.submitDecision(
      'app-1',
      { decision: 'APPROVE', reason: 'Hợp lệ', reportVersionId: 'ver-1' },
      'idem-dec-http',
    );
    await v2HttpPhase06Client.admin.issueNewReportVersion(
      'app-1',
      'idem-ver-http',
    );
    await v2HttpPhase06Client.lender.decide(
      'app-1',
      { decision: 'AGREE', reason: 'Đủ điều kiện giải ngân', reportVersionId: 'ver-1' },
      'idem-bank-dec-http',
    );
    await v2HttpPhase06Client.lender.getReceipt('app-1');

    const headerAt = (idx: number, key: string) =>
      (fetchMock.mock.calls[idx][1].headers as Headers).get(key);

    // 0. GET /api/v2/admin/applications/app-1
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/admin/applications/app-1');
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');

    // 1. GET pdfPath (inline)
    expect(fetchMock.mock.calls[1][0]).toBe(pdfPath);
    expect(headerAt(1, 'Authorization')).toBe('Bearer phase06-bearer-token');

    // 2. GET pdfPath?download=true (attachment)
    expect(fetchMock.mock.calls[2][0]).toBe(`${pdfPath}?download=true`);

    // 3. PUT /api/v2/admin/applications/app-1/report/versions/ver-1/viewed
    expect(fetchMock.mock.calls[3][0]).toBe(
      '/api/v2/admin/applications/app-1/report/versions/ver-1/viewed',
    );
    expect(fetchMock.mock.calls[3][1].method).toBe('PUT');

    // 4. POST /api/v2/admin/applications/app-1/decision with reportVersionId
    expect(fetchMock.mock.calls[4][0]).toBe(
      '/api/v2/admin/applications/app-1/decision',
    );
    expect(headerAt(4, 'Idempotency-Key')).toBe('idem-dec-http');
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).toEqual({
      decision: 'APPROVE',
      reason: 'Hợp lệ',
      reportVersionId: 'ver-1',
    });

    // 5. POST /api/v2/admin/applications/app-1/report/versions
    expect(fetchMock.mock.calls[5][0]).toBe(
      '/api/v2/admin/applications/app-1/report/versions',
    );
    expect(headerAt(5, 'Idempotency-Key')).toBe('idem-ver-http');

    // 6. POST /api/v2/lender/applications/app-1/decision
    expect(fetchMock.mock.calls[6][0]).toBe(
      '/api/v2/lender/applications/app-1/decision',
    );
    expect(headerAt(6, 'Idempotency-Key')).toBe('idem-bank-dec-http');
    expect(JSON.parse(fetchMock.mock.calls[6][1].body)).toEqual({
      decision: 'AGREE',
      reason: 'Đủ điều kiện giải ngân',
      reportVersionId: 'ver-1',
    });

    // 7. GET /api/v2/lender/applications/app-1/receipt
    expect(fetchMock.mock.calls[7][0]).toBe(
      '/api/v2/lender/applications/app-1/receipt',
    );
    expect(fetchMock.mock.calls[7][1].method).toBe('GET');
  });

  it('uses the authenticated role-scoped loan application PDF endpoint and maps old or unauthorized records to 404', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="loan-app-app-22.pdf"',
        }),
        blob: async () => new Blob(['%PDF-1.4 app-22'], { type: 'application/pdf' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: false,
          error: { code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ.' },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const pdf = await v2HttpPhase06Client.loanApplications.fetchPdf(
      'lender',
      'app-22',
    );
    expect(pdf.ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/v2/lender/applications/app-22/loan-application/pdf',
    );
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
    expect(
      (fetchMock.mock.calls[0][1].headers as Headers).get('Authorization'),
    ).toBe('Bearer phase06-bearer-token');
    expect(pdf.ok && pdf.data.filename).toBe('loan-app-app-22.pdf');

    const missing = await v2HttpPhase06Client.loanApplications.fetchPdf(
      'admin',
      'old-app',
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe('NOT_FOUND');
  });
});

describe('FinTrust v0.2 Phase 06 — SSR Render Checks', () => {
  beforeEach(() => {
    installMemoryStorages();
  });

  it('renders AdminApplicationsPanel, LenderApplicationsPanel, V2InboxPanel, and ReportPdfPanel cleanly', () => {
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

    expect(wrap(<AdminApplicationsPanel />, '/admin/review-queue')).toContain(
      'Hàng đợi thẩm định FinTrust',
    );
    expect(
      wrap(
        <Routes>
          <Route
            path="/admin/applications/:applicationId"
            element={<AdminApplicationsPanel />}
          />
        </Routes>,
        `/admin/applications/${FIXTURE_P06_APP_IDS.hdWaitingAssigned}`,
      ),
    ).toContain(FIXTURE_P06_APP_IDS.hdWaitingAssigned);
    expect(wrap(<LenderApplicationsPanel />, '/lender/applications')).toContain(
      'Hồ sơ vay',
    );
    expect(wrap(<V2InboxPanel scope="admin" />)).toContain('Hộp thư thông báo');
    const dialogHtml = wrap(
      <ReportPdfPanel
        scope="admin"
        applicationId={FIXTURE_P06_APP_IDS.hdWaitingAssigned}
        onClose={() => {}}
      />,
    );
    expect(dialogHtml).toContain('<dialog class="ft-report-dialog"');
    expect(dialogHtml).toContain('Báo cáo thẩm định PDF');
    expect(
      wrap(
        <LoanApplicationPdfAction
          scope="admin"
          applicationId={FIXTURE_P06_APP_IDS.hdWaitingAssigned}
        />,
      ),
    ).toContain('Tải Hồ sơ đề nghị vay');
  });
});
