import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  BarChart3,
  Blocks,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GitBranch,
  Layers,
  Lock,
  Palette,
  Scale,
  ShieldCheck,
  Users,
  Workflow,
} from 'lucide-react';

const TRUST_ITEMS = [
  {
    title: 'Tổ chức được xác minh',
    description:
      'Thông tin tổ chức được kiểm tra theo quy trình xác minh của FinTrust trước khi công bố gói vay.',
    icon: ShieldCheck,
  },
  {
    title: 'So sánh minh bạch',
    description:
      'Người dùng dễ dàng tìm hiểu lãi suất, hạn mức và điều kiện của các gói vay trên cùng một chuẩn dữ liệu.',
    icon: Scale,
  },
  {
    title: 'Bảo vệ thông tin',
    description:
      'Thông tin cá nhân được xử lý theo cơ chế bảo mật và phân quyền của nền tảng theo từng vai trò.',
    icon: Lock,
  },
  {
    title: 'Điều kiện rõ ràng',
    description:
      'Các thông tin gói vay, kỳ hạn và phương thức trả nợ được trình bày công khai để hỗ trợ lựa chọn.',
    icon: FileCheck2,
  },
];

const PARTNER_BENEFITS = [
  'Tiếp cận người vay đang có nhu cầu tài chính',
  'Công bố và quản lý gói vay tập trung',
  'Hỗ trợ phân tích sức khỏe tài chính',
  'Quản lý và theo dõi hồ sơ',
  'Xây dựng hồ sơ thương hiệu công khai',
  'Tăng khả năng xác minh và truy xuất dữ liệu',
];

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Đăng ký',
    description: 'Cung cấp thông tin tổ chức và tài khoản quản trị theo yêu cầu.',
    icon: Building2,
  },
  {
    step: '02',
    title: 'Xác minh và thẩm định',
    description:
      'FinTrust kiểm tra thông tin và xử lý hồ sơ đăng ký theo quy trình quản trị.',
    icon: ShieldCheck,
  },
  {
    step: '03',
    title: 'Thiết lập hồ sơ thương hiệu',
    description:
      'Tổ chức hoàn thiện Avatar, ảnh bìa, mô tả và thông tin giới thiệu theo quyền hạn được cấp.',
    icon: Palette,
  },
  {
    step: '04',
    title: 'Công bố gói vay',
    description:
      'Tạo phiên bản gói vay và công bố công khai để người dùng tìm hiểu và so sánh.',
    icon: ClipboardCheck,
  },
];

export function TrustTransparencySection() {
  return (
    <section className="ft-lp-trust" aria-labelledby="lenders-trust-title">
      <div className="ft-container">
        <div className="ft-lp-section-head">
          <div>
            <h2 id="lenders-trust-title" className="ft-lp-section-title">
              An tâm hơn với mỗi lựa chọn tài chính.
            </h2>
            <p className="ft-lp-section-sub">
              Mọi tổ chức hiển thị trên danh mục công khai đều tuân thủ chuẩn
              trình bày điều kiện vay rõ ràng của FinTrust.
            </p>
          </div>
        </div>

        <div className="ft-lp-grid-4">
          {TRUST_ITEMS.map(({ title, description, icon: Icon }) => (
            <article key={title} className="ft-lp-feature-card ft-ed-scroll-item">
              <div className="ft-lp-icon-box">
                <Icon size={20} aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                {title}
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.875rem',
                  color: '#64748B',
                  lineHeight: 1.55,
                }}
              >
                {description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PartnerBenefitsBentoSection({
  onScrollToOnboarding,
}: {
  onScrollToOnboarding: () => void;
}) {
  return (
    <section
      className="ft-lp-partner-section"
      aria-labelledby="partner-benefits-title"
    >
      <div className="ft-container">
        <div className="ft-lp-partner-split">
          {/* Cột trái: Thông tin, các thẻ lợi ích và nút hành động */}
          <div className="ft-lp-partner-left">
            <span className="ft-lp-partner-eyebrow">
              Dành cho tổ chức cho vay
            </span>
            <h2 id="partner-benefits-title" className="ft-lp-partner-title">
              Mở rộng thị trường. Nâng tầm năng lực cho vay.
            </h2>
            <p className="ft-lp-partner-sub">
              Tham gia hệ sinh thái FinTrust để tiếp cận người vay, nâng cao nhận
              diện thương hiệu và tối ưu quy trình quản lý các sản phẩm tài chính.
            </p>

            <div className="ft-lp-benefits-pills" aria-label="Lợi ích đối tác">
              {PARTNER_BENEFITS.map((benefit) => (
                <span key={benefit} className="ft-lp-benefit-pill">
                  <CheckCircle2
                    size={14}
                    color="#34D399"
                    aria-hidden="true"
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                  <span>{benefit}</span>
                </span>
              ))}
            </div>

            <div className="ft-lp-partner-actions">
              <Link to="/register" className="ft-ed-btn ft-ed-btn-emerald">
                Đăng ký trở thành đối tác
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <button
                type="button"
                className="ft-btn ft-btn-outline"
                style={{
                  background: 'transparent',
                  color: '#FFFFFF',
                  borderColor: 'rgba(255,255,255,0.28)',
                  minHeight: 46,
                }}
                onClick={onScrollToOnboarding}
              >
                <ArrowDown size={15} aria-hidden="true" />
                Tìm hiểu quy trình tham gia
              </button>
            </div>
          </div>

          {/* Cột phải: Bento Grid 3 ô thu gọn cân đối */}
          <div className="ft-lp-bento-grid">
            {/* CARD 01 — Top-Left */}
            <article className="ft-lp-bento-card ft-ed-scroll-item">
              <div className="ft-stack-sm" style={{ gap: 6 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: 'rgba(52, 211, 153, 0.16)',
                    color: '#34D399',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Users size={16} aria-hidden="true" />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.96875rem', color: '#FFFFFF' }}>
                  Mở rộng thị trường
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.78125rem',
                    color: '#CBD5E1',
                    lineHeight: 1.45,
                  }}
                >
                  Tiếp cận người vay đang so sánh gói vay và xây dựng hồ sơ
                  thương hiệu chuẩn hóa.
                </p>
              </div>

              <svg
                viewBox="0 0 240 42"
                style={{ width: '100%', height: 'auto', display: 'block' }}
                aria-hidden="true"
              >
                <line
                  x1="24"
                  y1="21"
                  x2="112"
                  y2="21"
                  stroke="#34D399"
                  strokeOpacity="0.45"
                  strokeDasharray="4 4"
                  strokeWidth="1.8"
                />
                <line
                  x1="128"
                  y1="21"
                  x2="216"
                  y2="21"
                  stroke="#34D399"
                  strokeOpacity="0.45"
                  strokeDasharray="4 4"
                  strokeWidth="1.8"
                />
                <circle cx="20" cy="21" r="11" fill="rgba(52,211,153,0.18)" stroke="#34D399" strokeWidth="1.4" />
                <circle cx="120" cy="21" r="15" fill="#047857" stroke="#A7F3D0" strokeWidth="1.4" />
                <circle cx="220" cy="21" r="11" fill="rgba(255,255,255,0.12)" stroke="#CBD5E1" strokeWidth="1.4" />
                <text x="120" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">F</text>
              </svg>
            </article>

            {/* CARD 02 — Bottom-Left */}
            <article className="ft-lp-bento-card ft-ed-scroll-item">
              <div className="ft-stack-sm" style={{ gap: 6 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: 'rgba(52, 211, 153, 0.16)',
                    color: '#34D399',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Workflow size={16} aria-hidden="true" />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.96875rem', color: '#FFFFFF' }}>
                  Tối ưu vận hành
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.78125rem',
                    color: '#CBD5E1',
                    lineHeight: 1.45,
                  }}
                >
                  Quản lý gói vay, phân công nhân sự và theo dõi hồ sơ tập trung.
                </p>
              </div>

              <div className="ft-stack-sm" style={{ gap: 5 }}>
                {[
                  ['Công bố gói vay', 'Hoạt động'],
                  ['Phân công nhân sự', 'Theo vai trò'],
                  ['Báo cáo FHS (0–100)', 'Đồng bộ PDF'],
                ].map(([label, state]) => (
                  <div
                    key={label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '4px 8px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.06)',
                      fontSize: '0.72rem',
                    }}
                  >
                    <span style={{ color: '#E2E8F0' }}>{label}</span>
                    <span style={{ color: '#34D399', fontWeight: 600 }}>{state}</span>
                  </div>
                ))}
              </div>
            </article>

            {/* CARD 03 — Right Tall Flat 2D Product Showcase (Compact) */}
            <article
              className="ft-lp-bento-card ft-lp-bento-card--tall ft-ed-scroll-item"
              aria-label="Minh họa giao diện FinTrust Partner Analytics"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  paddingBottom: 9,
                  borderBottom: '1px solid #E2E8F0',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      background: '#00664F',
                      color: '#FFFFFF',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                    }}
                    aria-hidden="true"
                  >
                    F
                  </span>
                  <div>
                    <strong style={{ fontSize: '0.84375rem', display: 'block' }}>
                      FinTrust Partner Analytics
                    </strong>
                    <span style={{ fontSize: '0.68rem', color: '#64748B' }}>
                      Cổng vận hành gói vay
                    </span>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '0.65rem',
                    fontWeight: 600,
                    padding: '2px 7px',
                    borderRadius: 6,
                    background: '#F1F5F9',
                    color: '#475569',
                  }}
                >
                  Dữ liệu minh họa sản phẩm
                </span>
              </div>

              <div className="ft-lp-mini-kpis">
                <div className="ft-lp-mini-kpi">
                  <div style={{ fontSize: '0.65rem', color: '#64748B' }}>
                    Gói công bố
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '0.96875rem', fontWeight: 800, color: '#0F172A' }}
                  >
                    04
                  </div>
                </div>
                <div className="ft-lp-mini-kpi">
                  <div style={{ fontSize: '0.65rem', color: '#64748B' }}>
                    Chờ duyệt
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '0.96875rem', fontWeight: 800, color: '#D97706' }}
                  >
                    12
                  </div>
                </div>
                <div className="ft-lp-mini-kpi">
                  <div style={{ fontSize: '0.65rem', color: '#64748B' }}>
                    FHS TB
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '0.96875rem', fontWeight: 800, color: '#00664F' }}
                  >
                    76/100
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 8,
                  padding: '9px 11px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                    fontSize: '0.72rem',
                  }}
                >
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Activity size={13} color="#00664F" aria-hidden="true" />
                    Hoạt động hồ sơ (Minh họa)
                  </strong>
                  <span style={{ color: '#64748B' }}>6 kỳ</span>
                </div>
                <svg
                  viewBox="0 0 360 88"
                  style={{ width: '100%', height: 'auto', display: 'block' }}
                  role="img"
                  aria-label="Biểu đồ đường 2D minh họa hoạt động hồ sơ trên FinTrust Partner"
                >
                  <defs>
                    <linearGradient id="partnerArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[20, 48, 76].map((y) => (
                    <line
                      key={y}
                      x1="8"
                      y1={y}
                      x2="352"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                  ))}
                  <path
                    d="M 14 70 C 56 64, 84 50, 128 46 C 172 42, 204 28, 248 31 C 292 34, 318 18, 346 14 L 346 78 L 14 78 Z"
                    fill="url(#partnerArea)"
                  />
                  <path
                    d="M 14 70 C 56 64, 84 50, 128 46 C 172 42, 204 28, 248 31 C 292 34, 318 18, 346 14"
                    fill="none"
                    stroke="#047857"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  {[
                    [14, 70],
                    [82, 52],
                    [150, 42],
                    [218, 30],
                    [286, 29],
                    [346, 14],
                  ].map(([cx, cy]) => (
                    <circle
                      key={`${cx}-${cy}`}
                      cx={cx}
                      cy={cy}
                      r="3"
                      fill="#FFFFFF"
                      stroke="#047857"
                      strokeWidth="1.8"
                    />
                  ))}
                </svg>
              </div>

              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 8,
                  padding: '9px 11px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                    fontSize: '0.72rem',
                  }}
                >
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <BarChart3 size={13} color="#00664F" aria-hidden="true" />
                    Phân bố FHS 0–100 (Minh họa)
                  </strong>
                  <span style={{ color: '#64748B' }}>D/A/R/I</span>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: 8,
                    alignItems: 'end',
                    height: 48,
                  }}
                >
                  {[
                    { label: '0–49 (Yếu)', h: 14, color: '#DC2626' },
                    { label: '50–69', h: 28, color: '#F59E0B' },
                    { label: '70–84', h: 44, color: '#2563EB' },
                    { label: '85–100', h: 30, color: '#047857' },
                  ].map((bar) => (
                    <div
                      key={bar.label}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: bar.h,
                          borderRadius: '3px 3px 2px 2px',
                          background: bar.color,
                        }}
                      />
                      <span style={{ fontSize: '0.62rem', color: '#64748B' }}>
                        {bar.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}

export function TechnologyShowcaseSection() {
  return (
    <section className="ft-lp-tech" aria-labelledby="lenders-tech-title">
      <div className="ft-container">
        <div className="ft-lp-section-head">
          <div>
            <h2 id="lenders-tech-title" className="ft-lp-section-title">
              Công nghệ tạo nên sự khác biệt.
            </h2>
            <p className="ft-lp-section-sub">
              Kiến trúc chuẩn hóa hỗ trợ phân tích tài chính, xác minh tổ chức
              và truy xuất bằng chứng minh bạch.
            </p>
          </div>
        </div>

        <div className="ft-lp-grid-4">
          {/* Card 01: Financial Health Score (0–100 D/A/R/I) */}
          <article className="ft-lp-tech-card ft-ed-scroll-item">
            <div className="ft-stack-sm">
              <div className="ft-lp-icon-box">
                <BarChart3 size={20} aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Financial Health Score
              </h3>
              <p style={{ margin: 0, fontSize: '0.84375rem', color: '#475569', lineHeight: 1.55 }}>
                Đánh giá sức khỏe tài chính người vay trên thang điểm 0–100 (Tốt,
                Khá, Trung bình, Yếu) dựa trên thu nhập, chi tiêu thiết yếu và dữ liệu nợ. Hồ sơ
                dưới ngưỡng điểm sàn vẫn được nộp và chuyển sang xét duyệt thủ công.
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 700 }}>
                <span style={{ color: '#00664F' }}>Thang điểm thực tế</span>
                <span className="tabular-nums">0 – 100</span>
              </div>
              <div style={{ height: 7, borderRadius: 999, background: '#E2E8F0', overflow: 'hidden' }}>
                <div style={{ width: '78%', height: '100%', background: '#047857', borderRadius: 999 }} />
              </div>
            </div>
          </article>

          {/* Card 02: Identity & Verification */}
          <article className="ft-lp-tech-card ft-ed-scroll-item">
            <div className="ft-stack-sm">
              <div className="ft-lp-icon-box">
                <ShieldCheck size={20} aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Identity &amp; Verification
              </h3>
              <p style={{ margin: 0, fontSize: '0.84375rem', color: '#475569', lineHeight: 1.55 }}>
                Phân quyền rõ ràng giữa Người vay, Tổ chức cho vay và Quản trị
                FinTrust; mọi quyết định thẩm định đều có lý do và nhật ký kiểm toán.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="ft-lp-verified-pill">Xác minh tổ chức</span>
              <span className="ft-lp-verified-pill">RBAC theo vai trò</span>
            </div>
          </article>

          {/* Card 03: Stellar & Soroban */}
          <article className="ft-lp-tech-card ft-ed-scroll-item">
            <div className="ft-stack-sm">
              <div className="ft-lp-icon-box">
                <Blocks size={20} aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Stellar &amp; Soroban
              </h3>
              <p style={{ margin: 0, fontSize: '0.84375rem', color: '#475569', lineHeight: 1.55 }}>
                Ghi nhận bằng chứng băm (SHA-256) khi nộp hồ sơ trên Stellar
                Testnet để đối chiếu độc lập; các quy tắc giữ chỗ vốn đang tiếp tục hoàn thiện.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: '#00664F', fontWeight: 600 }}>
              <Layers size={14} aria-hidden="true" />
              <span>Proof v1 · Stellar Testnet</span>
            </div>
          </article>

          {/* Card 04: Digital Workflow */}
          <article className="ft-lp-tech-card ft-ed-scroll-item">
            <div className="ft-stack-sm">
              <div className="ft-lp-icon-box">
                <GitBranch size={20} aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Digital Workflow
              </h3>
              <p style={{ margin: 0, fontSize: '0.84375rem', color: '#475569', lineHeight: 1.55 }}>
                Số hóa xuyên suốt từ đăng ký tổ chức, công bố phiên bản gói vay,
                thẩm định báo cáo PDF đến theo dõi trạng thái hồ sơ.
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: '#00664F', fontWeight: 600 }}>
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Đăng ký → Xác minh → Công bố</span>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

export function PartnerOnboardingSection() {
  return (
    <section
      id="partner-onboarding"
      className="ft-lp-onboarding"
      aria-labelledby="onboarding-title"
    >
      <div className="ft-container">
        <div className="ft-lp-section-head">
          <div>
            <h2 id="onboarding-title" className="ft-lp-section-title">
              Trở thành tổ chức cho vay trên FinTrust như thế nào?
            </h2>
            <p className="ft-lp-section-sub">
              Quy trình 4 bước rõ ràng theo đúng luồng đăng ký và thẩm định hiện
              hành của nền tảng.
            </p>
          </div>
        </div>

        <ol className="ft-lp-stepper">
          {ONBOARDING_STEPS.map(({ step, title, description, icon: Icon }) => (
            <li key={step} className="ft-lp-step ft-ed-scroll-item">
              <div className="ft-lp-step-head">
                <span className="ft-lp-step-num">{step}</span>
                <Icon size={20} color="#00664F" aria-hidden="true" />
              </div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                {title}
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.875rem',
                  color: '#64748B',
                  lineHeight: 1.55,
                }}
              >
                {description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function FinalCtaBannerSection({
  onExploreClick,
}: {
  onExploreClick: () => void;
}) {
  return (
    <section className="ft-lp-final-cta" aria-labelledby="lenders-final-cta-title">
      <div className="ft-container">
        <div className="ft-lp-cta-banner">
          <div style={{ maxWidth: 560, position: 'relative', zIndex: 1 }}>
            <h2
              id="lenders-final-cta-title"
              style={{
                margin: 0,
                fontSize: 'clamp(1.5rem, 2.8vw, 2.125rem)',
                lineHeight: 1.2,
                color: '#FFFFFF',
                fontWeight: 800,
              }}
            >
              Tham gia hệ sinh thái FinTrust ngay hôm nay.
            </h2>
            <p
              style={{
                margin: '10px 0 0',
                fontSize: '0.96875rem',
                color: '#D1FAE5',
                lineHeight: 1.6,
              }}
            >
              Khám phá các tổ chức cho vay phù hợp hoặc trở thành đối tác để cùng
              xây dựng hệ sinh thái tài chính minh bạch.
            </p>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              position: 'relative',
              zIndex: 1,
            }}
          >
            <button
              type="button"
              className="ft-btn"
              style={{
                background: '#FFFFFF',
                color: '#00664F',
                borderColor: '#FFFFFF',
                minHeight: 46,
                fontWeight: 700,
              }}
              onClick={onExploreClick}
            >
              Khám phá tổ chức
            </button>
            <Link
              to="/register"
              className="ft-btn"
              style={{
                background: '#142638',
                color: '#FFFFFF',
                borderColor: '#142638',
                minHeight: 46,
                fontWeight: 700,
              }}
            >
              Đăng ký tổ chức cho vay
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
