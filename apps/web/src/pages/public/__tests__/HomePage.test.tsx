import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CompareProvider } from '../../../context/CompareContext';
import { SessionProvider } from '../../../context/SessionContext';
import { ToastProvider } from '../../../context/ToastContext';
import {
  HomePage,
  formatDisplayOrgName,
  formatDisplayPackageName,
} from '../HomePage';

function renderHomeHtml() {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/']}>
      <ToastProvider>
        <SessionProvider>
          <CompareProvider>
            <HomePage />
          </CompareProvider>
        </SessionProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('HomePage — Loan-Discovery Catalog Sync', () => {
  it('renders the existing catalog entry points and the expanded homepage', () => {
    const html = renderHomeHtml();

    // 1. Compact Opening
    expect(html).toContain('Tìm gói vay <span>phù hợp với bạn.</span>');
    expect(html).toContain('for="home-search-input"');
    expect(html).toContain('Tên gói vay hoặc tổ chức cho vay');
    expect(html).toContain('Tìm gói vay');
    expect(html).toContain('ft-home-btn-emerald');

    // 2. Featured packages section & navigation links
    expect(html).toContain('Gói vay nổi bật');
    expect(html).toContain('data-reveal-block="featured"');
    expect(html).toContain('Xem tất cả gói vay');
    expect(html).toContain('href="/loans"');
    expect(html).toContain('href="/loans/compare"');

    // 3. Borrowing process & iOS guide CTA
    expect(html).toContain('Quy trình vay');
    expect(html).toContain('data-reveal-block="process"');
    expect(html).toContain('data-reveal-state="visible"');
    expect(html).toContain('Xem điều kiện vay');
    expect(html).toContain('Nộp và theo dõi hồ sơ');
    expect(html).toContain('Quản lý khoản vay');
    expect(html).toContain('href="/app-guide"');

    expect(html).toContain('id="home-calc-amount"');
    expect(html).toContain('amountVnd=50000000&amp;termMonths=24&amp;maxAnnualInterestPct=12&amp;repaymentMethod=AMORTIZED_FIXED');
    for (const anchor of ['home-ecosystem', 'home-technology', 'home-team', 'home-contact']) {
      expect(html).toContain(`id="${anchor}"`);
      expect(html).toContain(`href="/#${anchor}"`);
    }

    // 4. Lender organization entry
    expect(html).toContain('Dành cho tổ chức cho vay');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/register"');

    // 5. Accessible keyboard FAQ
    expect(html).toContain('Câu hỏi thường gặp');
    expect(html).toContain('name="fintrust-home-faq" open');
    expect(html).toContain('<summary>Ai quyết định hồ sơ vay của tôi?');

    // 6. Clean display copy — no demo/simulation jargon or legacy routes on Home
    expect(html).not.toContain('href="/demo"');
    expect(html).not.toContain('Dữ liệu giả lập');
    expect(html).not.toContain('Môi trường mô phỏng');
    expect(html).not.toContain('Lưu ý bản trình diễn');
  });

  it('cleans demo suffixes and technical IDs only for Home display', () => {
    expect(formatDisplayOrgName('Hải Đăng Demo')).toBe('Hải Đăng');
    expect(formatDisplayOrgName('Mộc Ánh Demo')).toBe('Mộc Ánh');
    expect(formatDisplayOrgName('9c0c6aeb-23ce-5189-8530-f87d1ea6485f')).toBeNull();
    expect(formatDisplayOrgName('org-hai-dang')).toBeNull();
    expect(formatDisplayOrgName('')).toBeNull();
    expect(formatDisplayOrgName(undefined)).toBeNull();

    expect(formatDisplayPackageName('Gói vay org-moc-anh', 'Mộc Ánh')).toBe(
      'Gói vay Mộc Ánh',
    );
    expect(formatDisplayPackageName('Gói vay Mua nhà Demo', 'Hải Đăng')).toBe(
      'Gói vay Mua nhà',
    );
    expect(formatDisplayPackageName('Gói vay org-hai-dang', null)).toBe(
      'Gói vay',
    );
  });
});
