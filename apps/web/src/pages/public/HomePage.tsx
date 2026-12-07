import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileSearch,
  Search,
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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TECH_SLUG_PATTERN = /^org-[a-z0-9-]+$/i;
const INLINE_TECH_SLUG_PATTERN = /\borg-[a-z0-9-]+\b/gi;
const DEMO_WORDS_PATTERN =
  /\b(?:demo|mô phỏng|giả lập|dữ liệu mẫu|dữ liệu giả lập)\b/gi;

function cleanHomeCopy(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/[[(]\s*(?:demo|mô phỏng|giả lập)\s*[\])]/gi, ' ')
    .replace(DEMO_WORDS_PATTERN, ' ')
    .replace(/\s*[-·|:]\s*$/g, '')
    .replace(/^\s*[-·|:]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatDisplayOrgName(
  organizationName?: string | null,
): string | null {
  const cleaned = cleanHomeCopy(organizationName);
  if (
    !cleaned ||
    UUID_PATTERN.test(cleaned) ||
    TECH_SLUG_PATTERN.test(cleaned)
  ) {
    return null;
  }
  return cleaned;
}

export function formatDisplayPackageName(
  name: string,
  cleanedOrgName: string | null,
): string {
  let cleaned = cleanHomeCopy(name);
  if (INLINE_TECH_SLUG_PATTERN.test(cleaned)) {
    cleaned = cleaned
      .replace(INLINE_TECH_SLUG_PATTERN, cleanedOrgName ?? '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return cleaned || 'Gói vay công khai';
}

type RevealState = 'visible' | 'entered' | 'pending' | 'revealed';

function useOneTimeReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  const hasRevealedRef = useRef(false);
  const [state, setState] = useState<RevealState>('visible');

  useEffect(() => {
    if (hasRevealedRef.current) return;
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined'
    ) {
      hasRevealedRef.current = true;
      return;
    }
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      hasRevealedRef.current = true;
      return;
    }

    const node = ref.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      hasRevealedRef.current = true;
      setState('entered');
      return;
    }

    setState('pending');

    const revealOnce = () => {
      if (hasRevealedRef.current) return;
      hasRevealedRef.current = true;
      setState('revealed');
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            revealOnce();
            break;
          }
        }
      },
      { threshold: 0.01 },
    );

    const onScroll = () => {
      const currentRect = node.getBoundingClientRect();
      if (currentRect.top < window.innerHeight * 0.96) {
        revealOnce();
      }
    };

    observer.observe(node);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return { ref, state };
}

const PROCESS_STEPS = [
  {
    number: '1',
    title: 'Tìm gói vay',
    description:
      'Tra cứu nhanh lãi suất năm, hạn mức và kỳ hạn từ các gói vay đã công bố theo nhu cầu của bạn.',
    icon: Search,
  },
  {
    number: '2',
    title: 'Xem điều kiện vay',
    description:
      'Kiểm tra phương thức trả nợ, điều kiện áp dụng và ước tính khoản trả dự kiến cho từng lựa chọn.',
    icon: FileSearch,
  },
  {
    number: '3',
    title: 'Nộp và theo dõi hồ sơ',
    description:
      'Hoàn tất xác thực, gửi hồ sơ trên ứng dụng FinTrust iOS và theo dõi minh bạch tiến độ xét duyệt.',
    icon: ClipboardCheck,
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-role',
    q: 'FinTrust có trực tiếp cho vay hay phê duyệt tín dụng không?',
    a: 'Không. FinTrust kết nối người vay với các tổ chức cho vay đã được xác minh trên nền tảng. Điều kiện gói vay và quyết định cấp vốn thuộc tổ chức cung cấp.',
  },
  {
    id: 'faq-ios',
    q: 'Vì sao người vay hoàn tất xác thực và nộp hồ sơ trên ứng dụng iOS?',
    a: 'Trang Web công khai giúp bạn tra cứu, lọc và so sánh các gói vay đã công bố. Bước xác thực định danh, liên kết tài khoản nhận và nộp hồ sơ được thực hiện trên ứng dụng FinTrust iOS để đồng bộ mã hồ sơ xuyên suốt.',
  },
  {
    id: 'faq-compare',
    q: 'Tôi có thể so sánh nhiều gói vay trước khi chọn không?',
    a: 'Có. Bạn có thể mở danh sách gói vay, chọn tối đa các gói quan tâm để đối chiếu trực tiếp lãi suất năm, hạn mức, kỳ hạn và phương thức trả nợ trên trang So sánh.',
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

  const featuredReveal = useOneTimeReveal();
  const processReveal = useOneTimeReveal();

  const navigate = useNavigate();

  const loadFeatured = async () => {
    setLoading(true);
    setError(null);
    const res = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
    if (res.ok) {
      setFeatured(res.data.slice(0, 3));
    } else {
      setError(
        'Chưa tải được danh sách gói vay lúc này. Vui lòng thử lại sau ít phút.',
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadFeatured();
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    navigate(trimmed ? `/loans?q=${encodeURIComponent(trimmed)}` : '/loans');
  };

  return (
    <PublicLayout>
      <div className="ft-home-root">
        {/* 1. Compact Light Opening — Title, Borderless Slate Input, Emerald Primary CTA */}
        <section className="ft-home-hero" aria-labelledby="home-hero-title">
          <div className="ft-container">
            <div className="ft-home-hero-content ft-home-hero-enter">
              <h1 id="home-hero-title" className="ft-home-title">
                Tìm gói vay phù hợp
              </h1>

              <p className="ft-home-subtitle">
                Tra cứu minh bạch lãi suất năm, hạn mức và kỳ hạn từ các tổ chức
                cho vay đã được xác minh trên FinTrust.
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
                  Tên gói vay hoặc tổ chức cho vay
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
                      placeholder="Ví dụ: mua nhà, tiêu dùng, Hải Đăng..."
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    className="ft-home-btn ft-home-btn-emerald"
                  >
                    Tìm gói vay
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        {/* 2. Featured Loan Packages (immediately below opening, max 3, one-time reveal) */}
        <section
          className="ft-home-section ft-home-section-featured"
          aria-labelledby="home-featured-title"
        >
          <div className="ft-container">
            <div
              ref={featuredReveal.ref}
              className="ft-home-reveal"
              data-reveal-block="featured"
              data-reveal-state={featuredReveal.state}
            >
              <div className="ft-home-section-head">
                <div>
                  <h2 id="home-featured-title" className="ft-home-section-title">
                    Gói vay nổi bật
                  </h2>
                  <p className="ft-home-section-desc">
                    Đối chiếu nhanh lãi suất năm, hạn mức và kỳ hạn từ các gói
                    vay đang công bố.
                  </p>
                </div>
                <div className="ft-home-section-links">
                  <Link to="/loans/compare" className="ft-home-text-link">
                    <span>So sánh gói vay</span>
                  </Link>
                  <Link to="/loans" className="ft-home-text-link">
                    <span>Xem tất cả gói vay</span>
                    <ArrowRight
                      size={16}
                      className="ft-home-link-arrow"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </div>

              {loading ? (
                <div
                  className="ft-home-packages-grid"
                  role="status"
                  aria-label="Đang tải danh sách gói vay nổi bật"
                >
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="ft-home-skeleton-card"
                      aria-hidden="true"
                    >
                      <div
                        className="ft-home-skeleton-line"
                        style={{ width: '55%' }}
                      />
                      <div
                        className="ft-home-skeleton-line"
                        style={{ width: '85%', height: 'var(--ft-space-6)' }}
                      />
                      <div
                        className="ft-home-skeleton-line"
                        style={{ width: '100%', height: 'var(--ft-space-16)' }}
                      />
                      <div
                        className="ft-home-skeleton-line"
                        style={{ width: '38%', marginLeft: 'auto' }}
                      />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <ErrorState
                  title="Chưa thể tải danh sách gói vay"
                  description={error}
                  onRetry={loadFeatured}
                />
              ) : featured.length === 0 ? (
                <EmptyState
                  title="Hiện chưa có gói vay công khai"
                  description="Danh mục hiện chưa ghi nhận gói vay nào đang mở. Bạn có thể kiểm tra lại trong trang danh sách gói vay."
                  action={
                    <Link
                      to="/loans"
                      className="ft-home-btn ft-home-btn-outline"
                    >
                      Xem tất cả gói vay
                    </Link>
                  }
                />
              ) : (
                <div className="ft-home-packages-grid">
                  {featured.map((pkg) => {
                    const orgName = formatDisplayOrgName(pkg.organizationName);
                    const pkgTitle = formatDisplayPackageName(
                      pkg.name,
                      orgName,
                    );
                    const detailHref = `/loans/${encodeURIComponent(pkg.id)}`;

                    return (
                      <article key={pkg.id} className="ft-home-pkg-card">
                        <div className="ft-home-pkg-top">
                          <div className="ft-home-pkg-org-row">
                            {orgName ? (
                              <span className="ft-home-pkg-org">
                                <Building2 size={15} aria-hidden="true" />
                                <span>{orgName}</span>
                              </span>
                            ) : (
                              <span className="ft-home-pkg-org-spacer" />
                            )}
                            <span className="ft-home-pkg-method">
                              {REPAYMENT_SHORT[pkg.repaymentMethod]}
                            </span>
                          </div>

                          <h3 className="ft-home-pkg-name">
                            <Link to={detailHref}>{pkgTitle}</Link>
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
                          <Link to={detailHref} className="ft-home-text-link">
                            <span>Xem điều kiện vay</span>
                            <ArrowRight
                              size={16}
                              className="ft-home-link-arrow"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. Borrowing Process (3 Short Steps, one-time reveal) */}
        <section
          className="ft-home-section ft-home-section-surface"
          aria-labelledby="home-process-title"
        >
          <div className="ft-container">
            <div
              ref={processReveal.ref}
              className="ft-home-reveal"
              data-reveal-block="process"
              data-reveal-state={processReveal.state}
            >
              <div className="ft-home-section-head">
                <div>
                  <h2 id="home-process-title" className="ft-home-section-title">
                    Quy trình vay
                  </h2>
                  <p className="ft-home-section-desc">
                    Ba bước rõ ràng từ tìm gói vay trên Web đến hoàn tất và theo
                    dõi hồ sơ trên ứng dụng FinTrust.
                  </p>
                </div>
              </div>

              <div className="ft-home-process-grid">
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
                  Bước xác thực định danh, liên kết tài khoản và ký điều khoản
                  được thực hiện trực tiếp trên ứng dụng iOS.
                </p>
              </div>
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
                  tác.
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
                  Giải đáp nhanh về vai trò nền tảng, so sánh gói vay và cách
                  nộp hồ sơ.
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
