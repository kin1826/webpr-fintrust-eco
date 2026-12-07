import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { CompareProvider } from '../../../context/CompareContext';
import { SessionProvider } from '../../../context/SessionContext';
import { ToastProvider } from '../../../context/ToastContext';
import { HomePage } from '../HomePage';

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

describe('HomePage — Public Landing Redesign', () => {
  it('renders light hero with clear search label, single primary CTA, and required top-to-bottom sections', () => {
    const html = renderHomeHtml();

    // 1. Hero
    expect(html).toContain('Tìm gói vay phù hợp');
    expect(html).toContain('for="home-search-input"');
    expect(html).toContain('Tìm theo tên gói vay hoặc tổ chức cho vay');
    expect(html).toContain('Tìm gói vay');
    expect(html).toContain('Môi trường mô phỏng FinTrust');

    // 2. Featured packages section & view-all link
    expect(html).toContain('Gói vay nổi bật');
    expect(html).toContain('Xem tất cả gói vay');
    expect(html).toContain('href="/loans"');

    // 3. 3-step borrowing process & iOS guide CTA (readable without JS animation)
    expect(html).toContain('Quy trình vay trên FinTrust');
    expect(html).toContain('data-reveal-state="visible"');
    expect(html).toContain('Hoàn tất xác thực và nộp hồ sơ trên ứng dụng');
    expect(html).toContain('Theo dõi kết quả xét duyệt');
    expect(html).toContain('href="/app-guide"');

    // 4. Lender organization entry
    expect(html).toContain('Dành cho tổ chức cho vay');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/register"');

    // 5. Accessible keyboard FAQ with aria-expanded and aria-controls
    expect(html).toContain('Câu hỏi thường gặp');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="faq-role-panel"');

    // Must never leak legacy demo routes
    expect(html).not.toContain('href="/demo"');
  });
});
