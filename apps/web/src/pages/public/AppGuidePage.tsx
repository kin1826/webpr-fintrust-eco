import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { useEditorialReveal } from '../../hooks/useEditorialReveal';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type { V2PublicPackage } from '../../types/v2Phase04';
import { formatCompactVnd } from '../../utils/format';
import {
  REPAYMENT_SHORT_LABEL,
  formatCleanOrgName,
  formatCleanPackageName,
  formatRateValue,
} from '../../utils/displayText';
import { LoadingState } from '../../components/StateBlocks';

const IOS_STEPS = [
  {
    title: 'Đăng nhập và xác thực thông tin cá nhân',
    description:
      'Mở ứng dụng FinTrust trên iPhone, đăng nhập tài khoản khách hàng cá nhân và hoàn tất xác thực danh tính cùng thông tin tài chính cơ bản.',
    icon: ShieldCheck,
  },
  {
    title: 'Chọn gói vay và kiểm tra điều khoản',
    description:
      'Mở đúng gói vay bạn đã cân nhắc trên Web, nhập số tiền cùng kỳ hạn dự kiến và xem lại lịch trả nợ ước tính trước khi xác nhận gửi.',
    icon: FileSearch,
  },
  {
    title: 'Nộp hồ sơ và theo dõi tiến độ xét duyệt',
    description:
      'Gửi hồ sơ trực tiếp từ ứng dụng để tổ chức cung cấp gói vay thẩm định. Mọi cập nhật trạng thái và điều khoản phê duyệt đều hiển thị ngay trên điện thoại.',
    icon: ClipboardCheck,
  },
];

export function AppGuidePage() {
  const [searchParams] = useSearchParams();
  const packageId = searchParams.get('packageId');
  const [pkg, setPkg] = useState<V2PublicPackage | null>(null);
  const [loading, setLoading] = useState(Boolean(packageId));
  const [unavailable, setUnavailable] = useState(false);

  const stepsReveal = useEditorialReveal(!loading);

  useEffect(() => {
    if (!packageId) {
      setPkg(null);
      setLoading(false);
      setUnavailable(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setUnavailable(false);
    void v2Phase04Client.public.getPackage(packageId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setPkg(res.data);
      } else {
        setPkg(null);
        setUnavailable(true);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [packageId]);

  const orgName = pkg ? formatCleanOrgName(pkg.organizationName) : null;
  const packageTitle = pkg
    ? formatCleanPackageName(pkg.name, orgName)
    : null;

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-labelledby="ios-guide-title">
          <div className="ft-container">
            <Link
              to={pkg ? `/loans/${encodeURIComponent(pkg.id)}` : '/loans'}
              className="ft-ed-back-link"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {pkg ? 'Quay lại chi tiết gói vay' : 'Quay lại danh mục gói vay'}
            </Link>

            <div className="ft-ed-ios-layout">
              <div className="ft-stack-lg">
                <div className="ft-ed-hero-animate">
                  <h1 id="ios-guide-title" className="ft-ed-h1">
                    Nộp và theo dõi hồ sơ trên ứng dụng FinTrust iOS
                  </h1>
                  <p className="ft-ed-lead">
                    Bạn tìm kiếm, ước tính và so sánh gói vay trên Web, sau đó
                    xác thực danh tính và gửi hồ sơ trực tiếp trên ứng dụng
                    FinTrust iOS để đảm bảo an toàn thông tin cá nhân.
                  </p>
                </div>

                {/* Hành động chính đưa lên sớm cho cả desktop lẫn mobile */}
                <div className="ft-row ft-ed-hero-animate ft-ed-hero-animate--delay-1" style={{ gap: 10 }}>
                  <Link
                    to={pkg ? `/loans/${encodeURIComponent(pkg.id)}` : '/loans'}
                    className="ft-ed-btn ft-ed-btn-emerald"
                  >
                    {pkg ? 'Xem lại điều kiện gói đã chọn' : 'Khám phá danh mục gói vay'}
                    <ArrowRight
                      size={16}
                      className="ft-ed-icon-shift"
                      aria-hidden="true"
                    />
                  </Link>
                  <Link
                    to="/loans/compare"
                    className="ft-ed-btn ft-ed-btn-surface"
                  >
                    So sánh gói vay
                  </Link>
                </div>

                {loading ? (
                  <LoadingState label="Đang tải thông tin gói vay bạn vừa chọn..." />
                ) : pkg && packageTitle ? (
                  <section
                    className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-sm ft-ed-hero-animate ft-ed-hero-animate--delay-1"
                    aria-label="Gói vay bạn đang chọn"
                  >
                    <div className="ft-row" style={{ gap: 8 }}>
                      <CheckCircle2
                        size={18}
                        color="var(--ed-emerald)"
                        aria-hidden="true"
                      />
                      <strong>Gói vay bạn đang cân nhắc</strong>
                    </div>
                    <div className="ft-row-between" style={{ gap: 14 }}>
                      <div>
                        {orgName && (
                          <p className="ft-ed-pkg-org" style={{ marginBottom: 3 }}>
                            {orgName}
                          </p>
                        )}
                        <h2 className="ft-ed-h3">{packageTitle}</h2>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: '1.5rem',
                            fontWeight: 700,
                            color: 'var(--ed-emerald)',
                            lineHeight: 1.1,
                          }}
                        >
                          {formatRateValue(pkg.annualInterestPct)}%/năm
                        </div>
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ed-muted)',
                            marginTop: 4,
                          }}
                        >
                          {formatCompactVnd(pkg.minAmountVnd)} –{' '}
                          {formatCompactVnd(pkg.maxAmountVnd)} ·{' '}
                          {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
                        </div>
                      </div>
                    </div>
                  </section>
                ) : unavailable ? (
                  <div className="ft-alert ft-alert-warning" role="status">
                    <span>
                      Gói vay bạn vừa mở hiện không còn mở đăng ký. Bạn có thể
                      chọn gói vay phù hợp khác trong Danh mục trước khi nộp hồ
                      sơ trên FinTrust iOS.
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Minh họa giao diện FinTrust iOS */}
              <aside
                className="ft-ed-phone-stage ft-ed-hero-animate ft-ed-hero-animate--delay-2"
                aria-label="Minh họa màn hình nộp hồ sơ trên FinTrust iOS"
              >
                <div className="ft-ed-phone-frame">
                  <div className="ft-ed-phone-notch" aria-hidden="true" />
                  <div className="ft-stack-md">
                    <div className="ft-row-between">
                      <span
                        className="ft-row"
                        style={{ gap: 7, fontWeight: 700, fontSize: '0.95rem' }}
                      >
                        <span
                          className="ft-brand-mark"
                          style={{ width: 26, height: 26, fontSize: '0.8rem' }}
                          aria-hidden="true"
                        >
                          F
                        </span>
                        FinTrust iOS
                      </span>
                      <Smartphone
                        size={16}
                        color="var(--ed-emerald)"
                        aria-hidden="true"
                      />
                    </div>

                    <div
                      className="ft-ed-surface-card ft-ed-surface-card--accent"
                      style={{ padding: 16 }}
                    >
                      <p className="ft-ed-pkg-org" style={{ marginBottom: 4 }}>
                        {orgName ?? 'Tổ chức đã xác minh'}
                      </p>
                      <strong
                        style={{
                          display: 'block',
                          fontSize: '1rem',
                          color: 'var(--ed-ink)',
                        }}
                      >
                        {packageTitle ?? 'Gói vay bạn chọn từ danh mục'}
                      </strong>
                      {pkg ? (
                        <div style={{ marginTop: 10 }}>
                          <div
                            className="tabular-nums"
                            style={{
                              fontSize: '1.75rem',
                              fontWeight: 700,
                              color: 'var(--ed-emerald)',
                              lineHeight: 1.1,
                            }}
                          >
                            {formatRateValue(pkg.annualInterestPct)}%/năm
                          </div>
                          <div
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--ed-muted)',
                              marginTop: 6,
                            }}
                          >
                            {REPAYMENT_SHORT_LABEL[pkg.repaymentMethod]} ·{' '}
                            {pkg.minTermMonths}–{pkg.maxTermMonths} tháng
                          </div>
                        </div>
                      ) : (
                        <p
                          style={{
                            margin: '8px 0 0',
                            fontSize: '0.8125rem',
                            color: 'var(--ed-muted)',
                            lineHeight: 1.5,
                          }}
                        >
                          Lãi suất năm, hạn mức và kỳ hạn đồng bộ trực tiếp từ
                          danh mục công khai.
                        </p>
                      )}
                    </div>

                    <div
                      className="ft-ed-surface-card"
                      style={{ padding: 14, background: '#ffffff' }}
                    >
                      <strong style={{ fontSize: '0.875rem', display: 'block' }}>
                        Theo dõi tiến độ hồ sơ
                      </strong>
                      <p
                        style={{
                          margin: '5px 0 0',
                          fontSize: '0.8125rem',
                          color: 'var(--ed-muted)',
                          lineHeight: 1.5,
                        }}
                      >
                        Nhận thông báo khi tổ chức tiếp nhận, thẩm định và gửi
                        điều khoản xác nhận khoản vay.
                      </p>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* Section 2 xen kẽ: Phủ xanh nhạt mờ dần 2 mép — Ba bước thực hiện trên iOS */}
        <section
          className="ft-ed-navy-band"
          aria-labelledby="ios-steps-heading"
        >
          <div
            ref={stepsReveal.ref}
            className="ft-container"
            data-reveal-block="ios-steps"
            data-reveal-state={stepsReveal.state}
          >
            <div className="ft-ed-navy-band-head ft-ed-scroll-item">
              <h2 id="ios-steps-heading" className="ft-ed-h2">
                Ba bước thực hiện trên iOS
              </h2>
              <Link to="/loans" className="ft-ed-text-link">
                Chọn gói vay từ danh mục
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <ol className="ft-ed-cards-grid ft-ed-stagger-grid" style={{ margin: 0, padding: 0, listStyle: 'none', counterReset: 'ios-step' }}>
              {IOS_STEPS.map(({ title, description, icon: Icon }) => (
                <li
                  key={title}
                  className="ft-ed-ios-step ft-ed-scroll-item"
                >
                  <Icon
                    size={22}
                    color="var(--ed-emerald)"
                    aria-hidden="true"
                    style={{ marginBottom: 10 }}
                  />
                  <h3 className="ft-ed-h3" style={{ paddingRight: 44 }}>
                    {title}
                  </h3>
                  <p
                    style={{
                      margin: '8px 0 0',
                      color: 'var(--ed-muted)',
                      fontSize: '0.9375rem',
                      lineHeight: 1.6,
                    }}
                  >
                    {description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
