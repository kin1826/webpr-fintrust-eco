import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CompareProvider } from '../../../context/CompareContext';
import { SessionProvider } from '../../../context/SessionContext';
import { ToastProvider } from '../../../context/ToastContext';
import { MarketplacePage } from '../MarketplacePage';
import { PackageDetailPage } from '../PackageDetailPage';
import { ComparePackagesPage } from '../ComparePackagesPage';
import { LenderDirectoryPage } from '../LenderDirectoryPage';
import { LenderPublicDetailPage } from '../LenderPublicDetailPage';
import { AppGuidePage } from '../AppGuidePage';
import { LoginPage } from '../../auth/LoginPage';
import { RegisterOrganizationPage } from '../../auth/RegisterOrganizationPage';
import { AcceptInvitationPage } from '../../auth/AcceptInvitationPage';
import { NotFoundPage } from '../../NotFoundPage';
import {
  cleanDisplayText,
  formatCleanErrorMessage,
  formatCleanOrgName,
  formatCleanPackageName,
} from '../../../utils/displayText';

function renderPage(node: React.ReactNode, path: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <SessionProvider>
          <CompareProvider>{node}</CompareProvider>
        </SessionProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

const FORBIDDEN_DEMO_SNIPPETS = [
  'Dữ liệu giả lập',
  'Dữ liệu mẫu',
  'Môi trường mô phỏng',
  'Lưu ý bản trình diễn',
  'Chế độ Fixture',
  'Xcode Simulator',
  'Mẹo trình diễn',
  'DemoDataBadge',
];

describe('Editorial Redesign — All Non-Home Public & Auth Pages', () => {
  it('cleans Demo/simulation suffixes, technical slugs, and raw errors at display layer', () => {
    expect(cleanDisplayText('Hải Đăng Demo')).toBe('Hải Đăng');
    expect(cleanDisplayText('Báo cáo thẩm định (mô phỏng)')).toBe(
      'Báo cáo thẩm định',
    );
    expect(formatCleanOrgName('Mộc Ánh Demo')).toBe('Mộc Ánh');
    expect(formatCleanOrgName('org-hai-dang')).toBeNull();
    expect(
      formatCleanOrgName('9c0c6aeb-23ce-5189-8530-f87d1ea6485f'),
    ).toBeNull();
    expect(formatCleanPackageName('Gói vay org-moc-anh', 'Mộc Ánh')).toBe(
      'Gói vay Mộc Ánh',
    );
    expect(formatCleanErrorMessage('INTERNAL_ERROR: SQL timeout 500')).not.toContain(
      'SQL',
    );
  });

  it('renders editorial backdrop, fixed grid, 3 dots, and zero demo jargon across all public/auth routes', () => {
    const cases: Array<{ name: string; path: string; node: React.ReactNode }> = [
      { name: 'Marketplace', path: '/loans', node: <MarketplacePage /> },
      {
        name: 'PackageDetail',
        path: '/loans/pkg-1',
        node: (
          <Routes>
            <Route path="/loans/:packageId" element={<PackageDetailPage />} />
          </Routes>
        ),
      },
      { name: 'Compare', path: '/loans/compare', node: <ComparePackagesPage /> },
      { name: 'Lenders', path: '/lenders', node: <LenderDirectoryPage /> },
      {
        name: 'LenderDetail',
        path: '/lenders/org-1',
        node: (
          <Routes>
            <Route path="/lenders/:orgId" element={<LenderPublicDetailPage />} />
          </Routes>
        ),
      },
      { name: 'AppGuide', path: '/app-guide', node: <AppGuidePage /> },
      { name: 'Login', path: '/login', node: <LoginPage /> },
      { name: 'Register', path: '/register', node: <RegisterOrganizationPage /> },
      {
        name: 'AcceptInvitation',
        path: '/invitations/accept',
        node: <AcceptInvitationPage />,
      },
      { name: 'NotFound', path: '/khong-ton-tai', node: <NotFoundPage /> },
    ];

    for (const c of cases) {
      const html = renderPage(c.node, c.path);
      expect(html, `${c.name} should use editorial layout`).toContain(
        'ft-public-layout--editorial',
      );
      expect(html, `${c.name} should include fixed backdrop`).toContain(
        'ft-ed-backdrop',
      );
      expect(html, `${c.name} should include 3 falling dots`).toContain(
        'ft-ed-backdrop-dots',
      );
      for (const forbidden of FORBIDDEN_DEMO_SNIPPETS) {
        expect(html, `${c.name} should not contain "${forbidden}"`).not.toContain(
          forbidden,
        );
      }
      expect(html, `${c.name} should not leak literal "Demo"`).not.toMatch(
        /(?<![a-zA-Z])demo(?![a-zA-Z])/i,
      );
    }
  });
});
