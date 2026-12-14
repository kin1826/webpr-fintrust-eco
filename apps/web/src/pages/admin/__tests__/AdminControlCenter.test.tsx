import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  buildFtsSummary,
  formatShortAppCode,
  getApplicationStatusMeta,
} from '../../../services/adminDashboardAdapter';
import type { V2Report } from '../../../types/v2Phase06';

const mockUseSession = vi.fn();
vi.mock('../../../context/SessionContext', () => ({
  useSession: () => mockUseSession(),
}));

import { ToastProvider } from '../../../context/ToastContext';
import { AdminControlCenter } from '../control-center/AdminControlCenter';

describe('AdminControlCenter & adminDashboardAdapter', () => {
  it('computes FTS distribution strictly on FinTrust 0-100 scale', () => {
    const reports: V2Report[] = [
      {
        id: 'r1',
        applicationId: 'a1',
        version: 'v1',
        modelVersion: 'fts-v2',
        score: 32,
        components: { D: 30, A: 35, R: 31, I: 32 },
        summary: 'low',
        generatedAt: '2026-12-08T00:00:00Z',
        pdfVersionId: 'p1',
        pdfVersion: 1,
        pdfPath: '/p1',
        viewedAt: null,
      },
      {
        id: 'r2',
        applicationId: 'a2',
        version: 'v1',
        modelVersion: 'fts-v2',
        score: 78,
        components: { D: 80, A: 75, R: 78, I: 79 },
        summary: 'good',
        generatedAt: '2026-12-08T00:00:00Z',
        pdfVersionId: 'p2',
        pdfVersion: 1,
        pdfPath: '/p2',
        viewedAt: null,
      },
      {
        id: 'r3',
        applicationId: 'a3',
        version: 'v1',
        modelVersion: 'fts-v2',
        score: 91,
        components: { D: 90, A: 92, R: 91, I: 91 },
        summary: 'high',
        generatedAt: '2026-12-08T00:00:00Z',
        pdfVersionId: 'p3',
        pdfVersion: 1,
        pdfPath: '/p3',
        viewedAt: null,
      },
    ];

    const summary = buildFtsSummary(reports);
    expect(summary.scaleMax).toBe(100);
    expect(summary.evaluatedCount).toBe(3);
    expect(summary.averageScore).toBe(67);
    expect(summary.buckets.map((b) => b.count)).toEqual([1, 0, 1, 1]);
    expect(summary.buckets[0].tierLabel).toBe('Yếu');
  });

  it('distinguishes Admin review workflow from Lender decision workflow', () => {
    expect(getApplicationStatusMeta('WAITING_FINTRUST_ADMIN').workflowGroup).toBe(
      'admin',
    );
    expect(getApplicationStatusMeta('PENDING_BANK_CONFIRMATION').workflowGroup).toBe(
      'lender',
    );
    expect(formatShortAppCode('55aeadd0-3095-5b80-8744-9ba9c07c9370')).toBe(
      'FT-9370',
    );
  });

  it('renders FinTrust Admin Control Center shell with grouped sidebar, header, and date range filter', () => {
    mockUseSession.mockReturnValue({
      session: {
        userId: 'user-admin',
        displayName: 'FinTrust Admin',
        role: 'PLATFORM_ADMIN',
        organizationId: null,
        emailVerified: false,
      },
      expiresAt: '2026-12-09T00:00:00.000Z',
      authMode: 'api',
      signOut: vi.fn(),
    });

    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/admin']}>
        <ToastProvider>
          <Routes>
            <Route path="/admin" element={<AdminControlCenter />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(html).toContain('Tổng quan nền tảng');
    expect(html).toContain('aria-label="Preview hồ sơ mới"');
    expect(html).toContain('Doanh thu FinTrust');
    expect(html).toContain('Bảng điều hành');
    expect(html).toContain('Quản trị nền tảng');
    expect(html).toContain('Tài chính &amp; Blockchain');
    expect(html).toContain('7 ngày qua');
    expect(html).toContain('30 ngày qua');
    expect(html).toContain('90 ngày qua');
    // Must not dump raw admin UUID directly in the dashboard top card
    expect(html).not.toContain('Thông tin tài khoản Quản trị');
  });
});
