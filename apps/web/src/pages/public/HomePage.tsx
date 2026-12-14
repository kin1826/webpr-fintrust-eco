import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronDown, ClipboardCheck, FileSearch, Search, Smartphone, Wallet } from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage, V2RepaymentMethod } from '../../types/v2Phase04';
import { EmptyState, ErrorState } from '../../components/StateBlocks';
import { formatCompactVnd } from '../../utils/format';
import { FinancialHealthVisual } from './home/FinancialHealthVisual';
import { HomeContactCard, HomeExpansion, HomeIOSShowcase, HomePartnerDetails, HomeTeam } from './home/HomeExpansion';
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
  /(?<![\p{L}\p{N}])(?:demo|mô phỏng|giả lập|dữ liệu mẫu|dữ liệu giả lập)(?![\p{L}\p{N}])/giu;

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
  if (UUID_PATTERN.test(cleaned)) return 'Gói vay công khai';
  if (INLINE_TECH_SLUG_PATTERN.test(cleaned)) {
    cleaned = cleaned
      .replace(INLINE_TECH_SLUG_PATTERN, cleanedOrgName ?? '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return cleaned || 'Gói vay công khai';
}

const homeNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 20 });

function useOneTimeReveal(contentReady = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState('visible');

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    function reveal(item: Element, animated: boolean) {
      item.setAttribute('data-scroll-entered', animated ? 'animated' : 'instant');
      item.removeAttribute('data-scroll-pending');
      observer.unobserve(item);
      setState('revealed');
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.target.hasAttribute('data-scroll-pending')) {
          reveal(entry.target, true);
        }
      }
    }, { rootMargin: '0px 0px -72px 0px' });

    const items = [...node.querySelectorAll('.ft-home-scroll-item:not([data-scroll-entered])')];
    const viewportBottom = window.innerHeight;
    // Stage only offscreen items so content that has already appeared cannot flash.
    const offscreenItems = items.filter((item) => {
      if (item.getBoundingClientRect().top >= viewportBottom) return true;
      item.setAttribute('data-scroll-entered', 'instant');
      return false;
    });
    for (const item of offscreenItems) {
      item.setAttribute('data-scroll-pending', '');
      observer.observe(item);
    }

    function revealFocusedItem(event: FocusEvent) {
      const item = event.target instanceof Element
        ? event.target.closest('[data-scroll-pending]')
        : null;
      if (item && node?.contains(item)) reveal(item, false);
    }

    node.addEventListener('focusin', revealFocusedItem);
    return () => {
      observer.disconnect();
      node.removeEventListener('focusin', revealFocusedItem);
      offscreenItems.forEach((item) => item.removeAttribute('data-scroll-pending'));
    };
  }, [contentReady]);

  return { ref, state };
}

const suggestions = ['Tiêu dùng', 'Hải Đăng', 'Mộc Ánh'];

function catalogLink(keyword = '') {
  return keyword ? `/loans?q=${encodeURIComponent(keyword)}` : '/loans';
}

function trackHomePointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== 'mouse') return;

  const { style } = event.currentTarget;
  style.setProperty('--home-grid-x', `${event.clientX}px`);
  style.setProperty('--home-grid-y', `${event.clientY}px`);
}

function resetHomePointer(event: PointerEvent<HTMLDivElement>) {
  event.currentTarget.style.removeProperty('--home-grid-x');
  event.currentTarget.style.removeProperty('--home-grid-y');
}

const steps = [
  {
    title: 'Tìm gói vay',
    description: 'Bắt đầu với số tiền cần vay và thời gian bạn muốn trả. Chọn vài gói để đối chiếu trong danh mục.',
    icon: Search,
  },
  {
    title: 'Xem điều kiện vay',
    description: 'Đọc cách tính lãi, phương thức trả nợ và ước tính khoản trả mỗi tháng trước khi chọn.',
    icon: FileSearch,
  },
  {
    title: 'Nộp và theo dõi hồ sơ',
    description: 'Xác thực danh tính và gửi hồ sơ trên FinTrust iOS. Bạn có thể theo dõi tiến độ ngay trong ứng dụng.',
    icon: ClipboardCheck,
  },
  {
    title: 'Quản lý khoản vay',
    description: 'Sau khi khoản vay được giải ngân, xem lịch trả nợ và theo dõi các kỳ thanh toán trên iOS.',
    icon: Wallet,
  },
];

const questions = [
  {
    id: 'faq-role',
    question: 'Ai quyết định hồ sơ vay của tôi?',
    answer: 'Tổ chức cung cấp gói vay xem xét hồ sơ và quyết định cấp vốn. FinTrust giúp bạn tìm, so sánh các gói và theo dõi hồ sơ.',
  },
  {
    id: 'faq-estimate',
    question: 'Nên xem gì ngoài lãi suất năm?',
    answer: 'Hãy kiểm tra cách trả gốc và lãi, lịch trả từng tháng và các khoản phí ghi trong điều kiện vay. Bạn có thể dùng công cụ ở trang chi tiết để ước tính khoản trả, sau đó đối chiếu với điều khoản hợp đồng.',
  },
  {
    id: 'faq-compare',
    question: 'Tôi so sánh các gói vay ở đâu?',
    answer: 'Trong danh mục, chọn các gói bạn quan tâm rồi mở trang So sánh để xem lãi suất, hạn mức, kỳ hạn và phương thức trả nợ cạnh nhau.',
  },
  {
    id: 'faq-direct-lending',
    question: 'FinTrust có trực tiếp cho vay không?',
    answer: 'FinTrust kết nối người vay với các tổ chức công bố gói vay. Điều kiện và quyết định cấp vốn thuộc tổ chức cho vay.',
  },
  {
    id: 'faq-fts',
    question: 'FinTrust Score là gì?',
    answer: 'FTS là điểm đánh giá tài chính trên thang 100, dựa trên dòng tiền và khả năng trả nợ. Tổ chức cho vay có thể dùng điểm cùng các điều kiện khác khi thẩm định.',
  },
  {
    id: 'faq-data',
    question: 'Dữ liệu tài chính được xử lý như thế nào?',
    answer: 'FinTrust dùng dữ liệu trong phạm vi người vay đã cấp quyền. Khi cần tra cứu bổ sung, người vay có thể xem nguồn, mục đích và quyết định có chia sẻ hay không.',
  },
  {
    id: 'faq-start',
    question: 'Tôi nộp hồ sơ vay bằng cách nào?',
    answer: 'Chọn gói phù hợp rồi mở FinTrust iOS để xác minh danh tính, hoàn tất thông tin hồ sơ và theo dõi kết quả.',
  },
  {
    id: 'faq-partner',
    question: 'Tổ chức cho vay đăng ký tham gia bằng cách nào?',
    answer: 'Mở mục Đăng ký tổ chức, xác thực email và gửi hồ sơ pháp lý để FinTrust xem xét.',
  },
  {
    id: 'faq-support',
    question: 'Tôi cần hỗ trợ ở đâu?',
    answer: 'Xem hướng dẫn iOS để cài ứng dụng, xác minh danh tính và nộp hồ sơ. Với điều kiện hoặc khoản vay đã giải ngân, hãy trao đổi với tổ chức cho vay.',
  },
];

function FeaturedCard({ pkg }: { pkg: V2PublicPackage }) {
  const organization = formatDisplayOrgName(pkg.organizationName);
  const title = formatDisplayPackageName(pkg.name, organization);

  return (
    <article className="ft-home-pkg-card ft-home-scroll-item">
      <svg
        className="ft-home-pkg-wave"
        viewBox="0 0 320 190"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M 18 190 C 98 184, 152 104, 232 62 C 268 43, 296 34, 320 30 L 320 190 Z"
          fill="rgba(16, 185, 129, 0.09)"
        />
        <path
          d="M 96 190 C 166 178, 212 122, 274 96 C 292 88, 307 84, 320 82 L 320 190 Z"
          fill="rgba(16, 185, 129, 0.14)"
        />
      </svg>
      <header>
        {organization && <p className="ft-home-pkg-org">{organization}</p>}
        <h3>{title}</h3>
      </header>
      <dl className="ft-home-pkg-metrics">
        <div className="ft-home-rate">
          <dt>Lãi suất năm</dt>
          <dd>{homeNumber.format(pkg.annualInterestPct)}<small>%/năm</small></dd>
        </div>
        <div>
          <dt>Hạn mức vay</dt>
          <dd>{formatCompactVnd(pkg.minAmountVnd)} – {formatCompactVnd(pkg.maxAmountVnd)}</dd>
        </div>
        <div>
          <dt>Kỳ hạn</dt>
          <dd>{pkg.minTermMonths}–{pkg.maxTermMonths} tháng</dd>
        </div>
      </dl>
      <p className="ft-home-method">{REPAYMENT_SHORT[pkg.repaymentMethod]}</p>
      <Link to={`/loans/${encodeURIComponent(pkg.id)}`} className="ft-home-card-link" aria-label={`Xem điều kiện vay: ${title}`}>
        Xem điều kiện vay <ArrowUpRight size={19} aria-hidden="true" />
      </Link>
    </article>
  );
}

async function fetchFeatured() {
  const result = await v2Phase04Client.public.listPackages({ sort: 'RATE_ASC' });
  if (!result.ok) throw new Error(result.error.message);
  return result.data.slice(0, 3);
}

export function HomePage() {
  const heroRef = useRef<HTMLElement>(null);
  const [keyword, setKeyword] = useState('');
  const [catalog, setCatalog] = useState<V2PublicPackage[] | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const featured = useOneTimeReveal(Array.isArray(catalog) && catalog.length > 0);
  const process = useOneTimeReveal();
  const faq = useOneTimeReveal();
  const lenders = useOneTimeReveal();
  const navigate = useNavigate();

  useEffect(() => {
    let current = true;
    fetchFeatured().then(
      (packages) => { if (current) setCatalog(packages); },
      () => { if (current) setCatalog('error'); },
    );
    return () => { current = false; };
  }, [attempt]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(catalogLink(keyword.trim()));
  }

  return (
    <PublicLayout>
      <div className="ft-home-root" onPointerMove={trackHomePointer} onPointerLeave={resetHomePointer}>
        <div className="ft-home-backdrop" aria-hidden="true">
          <div className="ft-home-backdrop-dots">
            <span />
            <span />
            <span />
          </div>
        </div>
        <section ref={heroRef} className="ft-home-hero" aria-labelledby="home-hero-title">
          <div className="ft-container ft-home-hero-grid">
            <div className="ft-home-hero-content">
              <p className="ft-home-hero-eyebrow">Nền tảng kết nối tài chính</p>
              <h1 id="home-hero-title">Tìm gói vay <span>phù hợp với bạn.</span></h1>
              <p className="ft-home-subtitle">So sánh lãi suất, hạn mức và kỳ hạn từ các tổ chức cho vay.</p>
              <form onSubmit={search} className="ft-home-search-form" role="search" aria-label="Tìm gói vay">
                <label htmlFor="home-search-input">Tên gói vay hoặc tổ chức cho vay</label>
                <div className="ft-home-search-bar">
                  <Search size={20} aria-hidden="true" />
                  <input id="home-search-input" type="search" placeholder="Ví dụ: tiêu dùng" value={keyword} onChange={(event) => setKeyword(event.target.value)} />
                  <button type="submit" className="ft-home-btn ft-home-btn-emerald">Tìm gói vay <ArrowRight size={17} aria-hidden="true" /></button>
                </div>
              </form>
              <div className="ft-home-suggestions" aria-label="Gợi ý tìm nhanh">
                <span>Tìm nhanh</span>
                {suggestions.map((suggestion) => <Link key={suggestion} to={catalogLink(suggestion)}>{suggestion}</Link>)}
              </div>
            </div>
            <FinancialHealthVisual heroRef={heroRef} />
          </div>
          <div className="ft-container ft-home-hero-foot">
            <a
              href="#home-featured-title"
              className="ft-home-hero-jump"
              onClick={(event) => {
                const target = document.getElementById('home-featured-title');
                if (!target) return;
                event.preventDefault();
                const reduce = window.matchMedia?.(
                  '(prefers-reduced-motion: reduce)',
                ).matches;
                target.scrollIntoView({
                  behavior: reduce ? 'auto' : 'smooth',
                  block: 'start',
                });
                window.history.replaceState(null, '', '#home-featured-title');
              }}
            >
              <ArrowDown size={16} aria-hidden="true" />
              Khám phá gói vay
            </a>
          </div>
        </section>

        <section className="ft-home-featured" aria-labelledby="home-featured-title">
          <div ref={featured.ref} className="ft-container" data-reveal-block="featured" data-reveal-state={featured.state}>
            <div className="ft-home-section-head ft-home-scroll-item">
              <h2 id="home-featured-title">Gói vay nổi bật</h2>
              <Link to="/loans" className="ft-home-text-link">Xem tất cả gói vay <ArrowRight size={17} aria-hidden="true" /></Link>
            </div>
            <div className="ft-home-featured-body" aria-busy={catalog === 'loading'}>
              {catalog === 'loading' ? (
                <div className="ft-home-packages-grid" role="status" aria-label="Đang tải gói vay">
                  {[1, 2, 3].map((index) => <div key={index} className="ft-home-skeleton-card" aria-hidden="true"><span /><span /><span /></div>)}
                </div>
              ) : catalog === 'error' ? (
                <ErrorState title="Chưa thể tải danh sách gói vay" description="Bạn có thể tải lại danh sách ngay tại đây." onRetry={() => { setCatalog('loading'); setAttempt(attempt + 1); }} />
              ) : catalog.length === 0 ? (
                <EmptyState title="Hiện chưa có gói vay công khai" description="Khi có gói vay mới, bạn sẽ thấy chúng tại đây." />
              ) : (
                <div className="ft-home-packages-grid">{catalog.map((pkg) => <FeaturedCard key={pkg.id} pkg={pkg} />)}</div>
              )}
            </div>
            <div className="ft-home-compare ft-home-scroll-item">
              <p>Đang cân nhắc vài lựa chọn? Chọn các gói bạn quan tâm trong danh mục để so sánh.</p>
              <Link to="/loans/compare" className="ft-home-text-link">Mở trang so sánh <ArrowRight size={17} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        <HomeExpansion />

        <section className="ft-home-process" aria-labelledby="home-process-title">
          <div ref={process.ref} className="ft-container" data-reveal-block="process" data-reveal-state={process.state}>
            <div className="ft-home-section-head ft-home-scroll-item">
              <h2 id="home-process-title">Quy trình vay</h2>
            </div>
            <ol className="ft-home-process-grid">
              {steps.map(({ title, description, icon: Icon }) => (
                <li key={title} className="ft-home-step-card ft-home-scroll-item">
                  <Icon size={24} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
            <Link to="/app-guide" className="ft-home-btn ft-home-btn-emerald ft-home-scroll-item"><Smartphone size={18} aria-hidden="true" /> Xem hướng dẫn ứng dụng iOS</Link>
          </div>
        </section>

        <HomeIOSShowcase />
        <HomeTeam />

        <section className="ft-home-faq" aria-labelledby="home-faq-title">
          <div ref={faq.ref} className="ft-container ft-home-faq-grid" data-reveal-block="faq" data-reveal-state={faq.state}>
            <div className="ft-home-scroll-item">
              <h2 id="home-faq-title">Câu hỏi thường gặp</h2>
            </div>
            <div className="ft-home-scroll-item">
              {questions.map(({ id, question, answer }, index) => (
                <details key={id} name="fintrust-home-faq" open={index === 0}>
                  <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
            <HomeContactCard />
          </div>
        </section>

        <aside className="ft-home-lenders">
          <div ref={lenders.ref} className="ft-container" data-reveal-block="lenders" data-reveal-state={lenders.state}>
            <div className="ft-home-section-head ft-home-scroll-item">
              <h2>Dành cho tổ chức cho vay</h2>
              <Link to="/register" className="ft-home-text-link">Đăng ký tổ chức <ArrowRight size={17} aria-hidden="true" /></Link>
            </div>
            <HomePartnerDetails />
          </div>
        </aside>
      </div>
    </PublicLayout>
  );
}
