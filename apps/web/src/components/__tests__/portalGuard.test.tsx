import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mockUseSession = vi.fn();

vi.mock('../../context/SessionContext', () => ({
  useSession: () => mockUseSession(),
}));

import { ToastProvider } from '../../context/ToastContext';
import {
  AdminWorkspacePage,
  BorrowerAccountPage,
  LenderWorkspacePage,
} from '../../pages/portal/PortalWorkspaces';
import type { V2Organization, V2Session } from '../../types/v2Auth';

function makeSessionState({
  session,
  sessionError = null,
  cachedOrganization = null,
}: {
  session: V2Session | null;
  sessionError?: string | null;
  cachedOrganization?: V2Organization | null;
}) {
  return {
    session,
    loading: false,
    expiresAt: session ? '2026-12-06T00:00:00.000Z' : null,
    sessionEpoch: 1,
    sessionError,
    sessionNotice: null,
    cachedOrganization,
    authMode: 'fixture' as const,
    sampleAccounts: [],
    refreshSession: vi.fn(),
    login: vi.fn(),
    registerLenderOwner: vi.fn(),
    signOut: vi.fn(),
    clearSessionNotice: vi.fn(),
  };
}

function renderRoute(initialEntry: string, element: React.ReactNode) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<div>LOGIN_REDIRECT</div>} />
          <Route path="*" element={element} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('PortalGuard, PortalLayout, and Role Workspaces (fintrust-v0.2-auth.1)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders LENDER_OWNER workspace with DRAFT org cache and blocks /admin (403)', () => {
    mockUseSession.mockReturnValue(
      makeSessionState({
        session: {
          userId: 'user-owner-1',
          displayName: 'Owner Test',
          role: 'LENDER_OWNER',
          organizationId: 'org-draft-1',
          emailVerified: false,
        },
        cachedOrganization: {
          id: 'org-draft-1',
          name: 'Ngân hàng Test Draft',
          status: 'DRAFT',
        },
      }),
    );

    const lenderHtml = renderRoute(
      '/lender',
      <LenderWorkspacePage section="overview" />,
    );
    expect(lenderHtml).toContain('Owner Test');
    expect(lenderHtml).toContain('Ngân hàng Test Draft');
    expect(lenderHtml).toContain('Bản nháp');
    expect(lenderHtml).toContain('Nhân sự');
    expect(lenderHtml).toContain('Đăng xuất');
    expect(lenderHtml).not.toContain('Đổi phiên demo');
    expect(lenderHtml).not.toContain('>P1<');

    const crossAdminHtml = renderRoute(
      '/admin/organizations',
      <AdminWorkspacePage section="organizations" />,
    );
    expect(crossAdminHtml).toContain('Khu vực chỉ dành cho Quản trị nền tảng');
    expect(crossAdminHtml).not.toContain('Bảng điều hành Quản trị nền tảng');
  });

  it('restricts LENDER_STAFF navigation and blocks /lender/staff direct URL (403)', () => {
    mockUseSession.mockReturnValue(
      makeSessionState({
        session: {
          userId: 'user-staff-1',
          displayName: 'Staff Test',
          role: 'LENDER_STAFF',
          organizationId: 'org-hd',
          emailVerified: false,
        },
      }),
    );

    const staffOverviewHtml = renderRoute(
      '/lender',
      <LenderWorkspacePage section="overview" />,
    );
    expect(staffOverviewHtml).toContain('Hồ sơ vay');
    expect(staffOverviewHtml).not.toContain('href="/lender/staff"');
    expect(staffOverviewHtml).not.toContain('href="/lender/organization"');
    expect(staffOverviewHtml).not.toContain('href="/lender/packages"');

    const staffForbiddenHtml = renderRoute(
      '/lender/staff',
      <LenderWorkspacePage section="staff" />,
    );
    expect(staffForbiddenHtml).toContain('Không đủ quyền truy cập mục này');
    expect(staffForbiddenHtml).not.toContain('Quản lý nhân sự tổ chức');
  });

  it('allows PLATFORM_ADMIN on /admin, allows BORROWER on /account, and fails closed on sessionError', () => {
    mockUseSession.mockReturnValue(
      makeSessionState({
        session: {
          userId: 'user-admin',
          displayName: 'FinTrust Demo Admin',
          role: 'PLATFORM_ADMIN',
          organizationId: null,
          emailVerified: false,
        },
      }),
    );
    const adminHtml = renderRoute(
      '/admin',
      <AdminWorkspacePage section="overview" />,
    );
    expect(adminHtml).toContain('Bảng điều hành Quản trị nền tảng');
    expect(adminHtml).not.toContain('href="/demo"');

    const adminOnLender = renderRoute(
      '/lender',
      <LenderWorkspacePage section="overview" />,
    );
    expect(adminOnLender).toContain('Không đủ quyền truy cập mục này');

    mockUseSession.mockReturnValue(
      makeSessionState({
        session: {
          userId: 'user-borrower-1',
          displayName: 'Borrower Demo',
          role: 'BORROWER',
          organizationId: null,
          emailVerified: false,
        },
      }),
    );
    const borrowerHtml = renderRoute('/account', <BorrowerAccountPage />);
    expect(borrowerHtml).toContain('Tài khoản Người vay (Ứng dụng iOS)');
    const borrowerOnAdmin = renderRoute(
      '/admin',
      <AdminWorkspacePage section="overview" />,
    );
    expect(borrowerOnAdmin).toContain('Khu vực chỉ dành cho Quản trị nền tảng');

    mockUseSession.mockReturnValue(
      makeSessionState({
        session: null,
        sessionError: 'Dịch vụ FinTrust tạm thời chưa sẵn sàng.',
      }),
    );
    const outageHtml = renderRoute(
      '/lender',
      <LenderWorkspacePage section="overview" />,
    );
    expect(outageHtml).toContain('Không thể xác minh phiên đăng nhập');
    expect(outageHtml).toContain('Thử lại');
    expect(outageHtml).not.toContain('Không gian Tổ chức cho vay');
  });
});
