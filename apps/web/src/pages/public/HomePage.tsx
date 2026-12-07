import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Search,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage, V2RepaymentMethod } from '../../types/v2Phase04';
import { EmptyState, ErrorState } from '../../components/StateBlocks';
import { formatCompactVnd } from '../../utils/format';
import '../../styles/home.css';

const REPAYMENT_SHORT: Record<V2RepaymentMethod, string> = {
  AMORTIZED_FIXED: 'Trả góp đều',
  EQUAL_PRINCIPAL: 'Trả gốc đều',
};

const PROCESS_STEPS = [
  {
    number: '1',
    title: 'Tìm gói vay phù hợp',
    description:
      'Tra cứu lãi suất năm, hạn mức và kỳ hạn từ các gói đã công bố của những tổ chức đang hoạt động.',
    icon: Search,
  },
  {
    number: '2',
    title: 'Hoàn tất xác thực và nộp hồ sơ trên ứng dụng',
    description:
      'Thực hiện định danh, đồng ý chia sẻ dữ liệu và gửi hồ sơ gắn đúng phiên bản gói vay trên ứng dụng FinTrust iOS.',
    icon: Smartphone,
  },
  {
    number: '3',
    title: 'Theo dõi kết quả xét duyệt',
    description:
      'Cập nhật minh bạch từng bước thẩm định, điều khoản đề nghị và biên nhận giải ngân mô phỏng theo cùng mã hồ sơ.',
    icon: ClipboardCheck,
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-role',
    q: 'FinTrust có trực tiếp cho vay hay phê duyệt tín dụng không?',
    a: 'Không. FinTrust kết nối người vay với các tổ chức cho vay đã được xác minh trên nền tảng. Mọi điều kiện gói vay và quyết định cấp vốn thuộc tổ chức cung cấp.',
  },
  {
    id: 'faq-ios',
    q: 'Vì sao người vay hoàn tất xác thực và nộp hồ sơ trên ứng dụng iOS?',
    a: 'Trang Web công khai dùng để tra cứu, lọc và so sánh các gói vay đã công bố. Quá trình xác thực định danh, liên kết tài khoản nhận và nộp hồ sơ vay được thực hiện trên ứng dụng FinTrust iOS để đồng bộ mã hồ sơ xuyên suốt.',
  },
  {
    id: 'faq-simulation',
    q: 'Các chỉ số điểm tài chính và giải ngân trên bản thử nghiệm có phải giao dịch thật không?',
    a: 'Không. Dữ liệu đánh giá, báo cáo thẩm định PDF và biên nhận giải ngân trong môi trường thử nghiệm hiện tại đều là dữ liệu mô phỏng, không kết nối ngân hàng hay CIC thật.',
  },
  {
    id: 'faq-estimate',
    q: 'Công cụ ước tính khoản trả có phải cam kết lãi suất chính thức không?',
    a: 'Không. Kết quả ước tính trên trang chi tiết gói chỉ dùng để tham khảo chi phí dự kiến theo phương thức trả góp đều hoặc trả gốc đều, không thay thế điều khoản hợp đồng chính thức.',
  },
];

export function HomePage() {
  const [keyword, setKeyword] = useState('');
  const [featured, setFeatured] = useState<V2PublicPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // One-time subtle scroll reveal for the Borrowing Process section only
  const processRef = useRef<HTMLDivElement | null>(null);
  const [revealState, setRevealState] = useState<'visible' | 'pending'>(
    'visible',
  );

  const navigate = useNavigate();

  const loadFeatured = async () => {
    setLoading(true);
    setError(null);
    const res = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
    if (res.ok) {
      setFeatured(res.data.slice(0, 3));
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadFeatured();
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const node = processRef.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    // If already in or above viewport on initial load, keep immediately visible
    if (rect.top < window.innerHeight * 0.92) {
      return;
    }

    setRevealState('pending');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealState('visible');
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    navigate(trimmed ? `/loans?q=${encodeURIComponent(trimmed)}` : '/loans');
  };

  return (
    <PublicLayout>
      <div className="ft-home-root">
        {/* 1. Light Hero — Navy Emphasis, Single Primary Action */}
        <section className="ft-home-hero" aria-labelledby="home-hero-title">
          <div className="ft-container">
            <div className="ft-home-hero-grid">
              <div className="ft-home-hero-content">
                <div className="ft-home-sim-pill">
                  <span className="ft-home-sim-dot" aria-hidden="true" />
                  <span>Môi trường mô phỏng FinTrust · Không phát sinh giao dịch thật</span>
                </div>

                <h1 id="home-hero-title" className="ft-home-title">
                  Tìm gói vay phù hợp
                </h1>

                <p className="ft-home-subtitle">
                  Tra cứu minh bạch lãi suất năm, hạn mức và kỳ hạn từ các tổ
                  chức cho vay đã được xác minh trên FinTrust trước khi nộp hồ
                  sơ trên ứng dụng.
                </p>

                <form
                  onSubmit={handleSearchSubmit}
                  className="ft-home-search-form"
                  role="search"
                  aria-label="Tìm kiếm gói vay công khai"
                >
                  <label
                    htmlFor="home-search-input"
                    className="ft-home-search-label"
                  >
                    Tìm theo tên gói vay hoặc tổ chức cho vay
                  </label>
                  <div className="ft-home-search-bar">
                    <div className="ft-home-search-input-wrap">
                      <Search
                        size={18}
                        className="ft-home-search-icon"
                        aria-hidden="true"
                      />
                      <input
                        id="home-search-input"
                        type="search"
                        className="ft-home-search-input"
                        placeholder="Ví dụ: tiêu dùng, Hải Đăng, Mộc Ánh..."
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      className="ft-home-btn ft-home-btn-navy"
                    >
                      Tìm gói vay
                    </button>
                  </div>
                  <p className="ft-home-search-hint">
                    Để trống ô tìm kiếm và bấm &ldquo;Tìm gói vay&rdquo; để xem
                    toàn bộ danh mục đang công bố.
                  </p>
                </form>
              </div>

              <aside
                className="ft-home-hero-aside"
                aria-label="Nguyên tắc minh bạch trên FinTrust"
              >
                <h2 className="ft-home-hero-aside-title">
                  Thông tin công khai theo phiên bản
                </h2>
                <ul className="ft-home-hero-principles">
                  <li>
                    <ShieldCheck size={18} aria-hidden="true" />
                    <span>
                      Chỉ hiển thị gói vay đã công bố từ tổ chức đang hoạt động.
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>
                      Lãi suất năm, hạn mức và phương thức trả nợ đồng bộ trực
                      tiếp từ danh mục API.
                    </span>
                  </li>
                  <li>
                    <Smartphone size={18} aria-hidden="true" />
                    <span>
                      Hồ sơ nộp trên ứng dụng iOS giữ nguyên mã theo dõi xuyên
                      suốt quá trình xét duyệt mô phỏng.
                    </span>
                  </li>
                </ul>
              </aside>
            </div>
          </div>
        </section>

        {/* 2. Featured Loan Packages (API-driven, max 3) */}
        <section
          className="ft-home-section"
          aria-labelledby="home-featured-title"
        >
          <div className="ft-container">
            <div className="ft-home-section-head">
              <div>
                <h2 id="home-featured-title" className="ft-home-section-title">
                  Gói vay nổi bật
                </h2>
                <p className="ft-home-section-desc">
                  Hiển thị tối đa 3 gói vay công khai từ danh mục hiện tại để
                  bạn đối chiếu nhanh lãi suất, hạn mức và kỳ hạn.
                </p>
              </div>
              <Link to="/loans" className="ft-home-text-link">
                <span>Xem tất cả gói vay</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            {loading ? (
              <div
                className="ft-home-packages-grid"
                role="status"
                aria-label="Đang tải danh sách gói vay nổi bật"
              >
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="ft-home-skeleton-card" aria-hidden="true">
                    <div className="ft-home-skeleton-line" style={{ width: '55%' }} />
                    <div className="ft-home-skeleton-line" style={{ width: '85%', height: 'var(--ft-space-6)' }} />
                    <div className="ft-home-skeleton-line" style={{ width: '100%', height: 'var(--ft-space-16)' }} />
                    <div className="ft-home-skeleton-line" style={{ width: '38%', marginLeft: 'auto' }} />
                  </div>
                ))}
              </div>
            ) : error ? (
              <ErrorState
                title="Không thể tải danh sách gói vay"
                description={error}
                onRetry={loadFeatured}
              />
            ) : featured.length === 0 ? (
              <EmptyState
                title="Hiện chưa có gói vay công khai"
                description="Danh mục hiện chưa ghi nhận gói vay nào đang mở. Bạn có thể kiểm tra lại trong trang danh sách gói vay."
                action={
                  <Link to="/loans" className="ft-home-btn ft-home-btn-outline">
                    Xem tất cả gói vay
                  </Link>
                }
              />
            ) : (
              <div className="ft-home-packages-grid">
                {featured.map((pkg) => (
                  <article key={pkg.id} className="ft-home-pkg-card">
                    <div className="ft-home-pkg-top">
                      <div className="ft-home-pkg-org-row">
                        <span className="ft-home-pkg-org">
                          <Building2 size={15} aria-hidden="true" />
                          <span>{pkg.organizationName ?? pkg.organizationId}</span>
                        </span>
                        <span className="ft-home-pkg-method">
                          {REPAYMENT_SHORT[pkg.repaymentMethod]}
                        </span>
                      </div>

                      <h3 className="ft-home-pkg-name">
                        <Link to={`/loans/${encodeURIComponent(pkg.id)}`}>
                          {pkg.name}
                        </Link>
                      </h3>

                      <dl className="ft-home-pkg-metrics">
                        <div>
                          <dt>Lãi suất năm</dt>
                          <dd className="ft-home-pkg-rate">
                            {pkg.annualInterestPct}%/năm
                          </dd>
                        </div>
                        <div>
                          <dt>Kỳ hạn</dt>
                          <dd>
                            {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
                          </dd>
                        </div>
                        <div className="ft-home-pkg-limit">
                          <dt>Hạn mức vay</dt>
                          <dd>
                            {formatCompactVnd(pkg.minAmountVnd)} –{' '}
                            {formatCompactVnd(pkg.maxAmountVnd)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="ft-home-pkg-footer">
                      <Link
                        to={`/loans/${encodeURIComponent(pkg.id)}`}
                        className="ft-home-text-link"
                      >
                        <span>Xem chi tiết gói</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 3. Borrowing Process (3 Real Steps + Emerald Dark Progression CTA) */}
        <section
          className="ft-home-section ft-home-section-surface"
          aria-labelledby="home-process-title"
        >
          <div className="ft-container">
            <div className="ft-home-section-head">
              <div>
                <h2 id="home-process-title" className="ft-home-section-title">
                  Quy trình vay trên FinTrust
                </h2>
                <p className="ft-home-section-desc">
                  Ba bước nối liền từ tra cứu gói vay công khai trên Web đến nộp
                  hồ sơ và nhận kết quả mô phỏng trên ứng dụng.
                </p>
              </div>
            </div>

            <div
              ref={processRef}
              className="ft-home-process-grid ft-home-reveal"
              data-reveal-state={revealState}
            >
              {PROCESS_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article key={step.number} className="ft-home-step-card">
                    <div className="ft-home-step-top">
                      <span
                        className="ft-home-step-num"
                        aria-label={`Bước ${step.number}`}
                      >
                        {step.number}
                      </span>
                      <Icon
                        size={20}
                        className="ft-home-step-icon"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="ft-home-step-title">{step.title}</h3>
                    <p className="ft-home-step-desc">{step.description}</p>
                  </article>
                );
              })}
            </div>

            <div className="ft-home-process-cta">
              <Link
                to="/app-guide"
                className="ft-home-btn ft-home-btn-emerald"
              >
                <Smartphone size={17} aria-hidden="true" />
                <span>Xem hướng dẫn ứng dụng iOS</span>
              </Link>
              <p className="ft-home-process-note">
                Bước xác thực danh tính, liên kết tài khoản và ký điều khoản
                được thực hiện trực tiếp trên ứng dụng iOS.
              </p>
            </div>
          </div>
        </section>

        {/* 4. Lender Organization Entry (/login & /register) */}
        <section
          className="ft-home-section"
          aria-labelledby="home-org-title"
        >
          <div className="ft-container">
            <div className="ft-home-org-card">
              <div className="ft-home-org-copy">
                <h2 id="home-org-title" className="ft-home-section-title">
                  Dành cho tổ chức cho vay
                </h2>
                <p className="ft-home-section-desc" style={{ marginTop: 0 }}>
                  Đăng ký hồ sơ tổ chức, quản lý nhân sự, công bố phiên bản gói
                  vay và tiếp nhận hồ sơ thẩm định trên cổng dành riêng cho đối
                  tác (môi trường mô phỏng).
                </p>
              </div>

              <div className="ft-home-org-actions">
                <Link to="/login" className="ft-home-btn ft-home-btn-navy">
                  Đăng nhập tổ chức
                </Link>
                <Link to="/register" className="ft-home-btn ft-home-btn-outline">
                  Đăng ký tổ chức
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Essential FAQ (Keyboard Accessible) */}
        <section
          className="ft-home-section ft-home-section-surface"
          aria-labelledby="home-faq-title"
        >
          <div className="ft-container">
            <div className="ft-home-section-head">
              <div>
                <h2 id="home-faq-title" className="ft-home-section-title">
                  Câu hỏi thường gặp
                </h2>
                <p className="ft-home-section-desc">
                  Giải đáp nhanh về vai trò nền tảng, cách nộp hồ sơ và phạm vi
                  dữ liệu mô phỏng.
                </p>
              </div>
            </div>

            <div className="ft-home-faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                const panelId = `${item.id}-panel`;
                const buttonId = `${item.id}-btn`;
                return (
                  <div key={item.id} className="ft-home-faq-item">
                    <h3 style={{ margin: 0 }}>
                      <button
                        id={buttonId}
                        type="button"
                        className="ft-home-faq-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                      >
                        <span>{item.q}</span>
                        {isOpen ? (
                          <ChevronUp size={18} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={18} aria-hidden="true" />
                        )}
                      </button>
                    </h3>
                    {isOpen && (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={buttonId}
                        className="ft-home-faq-panel"
                      >
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
