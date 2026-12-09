import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CompareProvider } from '../../../context/CompareContext';
import { SessionProvider } from '../../../context/SessionContext';
import { ToastProvider } from '../../../context/ToastContext';
import type { V2PublicPackage } from '../../../types/v2Phase04';
import { LenderDirectoryPage } from '../LenderDirectoryPage';
import {
  INITIAL_LENDER_FILTERS,
  buildPublicLenderSummaries,
  computePlatformPublicStats,
  filterAndSortLenders,
} from '../lenders/lendersData';

const SAMPLE_PACKAGES: V2PublicPackage[] = [
  {
    id: 'p1',
    organizationId: 'org-hd',
    organizationName: 'Hải Đăng Demo',
    packageVersionId: 'pv1',
    name: 'Gói vay Hải Đăng Tiêu Dùng',
    minAmountVnd: 10_000_000,
    maxAmountVnd: 100_000_000,
    minTermMonths: 6,
    maxTermMonths: 24,
    annualInterestPct: 12,
    repaymentMethod: 'EQUAL_PRINCIPAL',
  },
  {
    id: 'p2',
    organizationId: 'org-ma',
    organizationName: 'Mộc Ánh Demo',
    packageVersionId: 'pv2',
    name: 'Gói vay Mộc Ánh Linh Hoạt',
    minAmountVnd: 20_000_000,
    maxAmountVnd: 200_000_000,
    minTermMonths: 12,
    maxTermMonths: 36,
    annualInterestPct: 14.5,
    repaymentMethod: 'AMORTIZED_FIXED',
  },
];

describe('LenderDirectoryPage & lendersData', () => {
  it('aggregates, filters, and sorts organizations strictly from published packages', () => {
    const lenders = buildPublicLenderSummaries(SAMPLE_PACKAGES);
    expect(lenders).toHaveLength(2);
    expect(lenders[0].displayName).toBe('Hải Đăng');
    expect(lenders[0].initials).toBe('HĐ');

    const stats = computePlatformPublicStats(lenders, SAMPLE_PACKAGES);
    expect(stats).toEqual({
      verifiedOrganizations: 2,
      publishedPackages: 2,
      lowestRatePct: 12,
      highestLimitVnd: 200_000_000,
    });

    const filteredRate = filterAndSortLenders(lenders, {
      ...INITIAL_LENDER_FILTERS,
      maxRatePct: '12',
    });
    expect(filteredRate.map((l) => l.id)).toEqual(['org-hd']);

    const filteredLimit = filterAndSortLenders(lenders, {
      ...INITIAL_LENDER_FILTERS,
      minAmountM: '150',
      sort: 'LIMIT_DESC',
    });
    expect(filteredLimit.map((l) => l.id)).toEqual(['org-ma']);
  });

  it('renders all 8 sections, static Hero SVG, flat 3-cell Bento Grid, and zero demo jargon', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/lenders']}>
        <ToastProvider>
          <SessionProvider>
            <CompareProvider>
              <LenderDirectoryPage />
            </CompareProvider>
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(html).toContain('Kết nối người vay với tổ chức cho vay uy tín.');
    expect(html).toContain('/images/lenders-hero-buildings.svg');
    expect(html).toContain('Tìm tổ chức phù hợp với bạn');
    expect(html).toContain('An tâm hơn với mỗi lựa chọn tài chính.');
    expect(html).toContain('Mở rộng thị trường. Nâng tầm năng lực cho vay.');
    expect(html).toContain('FinTrust Partner Analytics');
    expect(html).toContain('Dữ liệu minh họa sản phẩm');
    expect(html).toContain('Công nghệ tạo nên sự khác biệt.');
    expect(html).toContain('Trở thành tổ chức cho vay trên FinTrust như thế nào?');
    expect(html).toContain('Tham gia hệ sinh thái FinTrust ngay hôm nay.');
    expect(html).not.toMatch(/(?<![a-zA-Z])demo(?![a-zA-Z])/i);
  });
});
