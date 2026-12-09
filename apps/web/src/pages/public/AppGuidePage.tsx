import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  QrCode,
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

const IOS_INSTALL_STEPS = [
  {
    title: 'Tải ứng dụng FinTrust trên iPhone',
    description:
      'Quét mã QR bằng camera iPhone hoặc chọn tải bản cài đặt FinTrust dành cho iOS 17 trở lên.',
    icon: Download,
  },
  {
    title: 'Đăng nhập và xác thực tài khoản',
    description:
      'Mở ứng dụng, đăng nhập tài khoản khách hàng cá nhân và hoàn tất xác thực thông tin tài chính cơ bản.',
    icon: ShieldCheck,
  },
  {
    title: 'Nộp hồ sơ và theo dõi tiến độ',
    description:
      'Chọn đúng gói vay bạn quan tâm, gửi hồ sơ trực tiếp và nhận thông báo thẩm định, giải ngân ngay trên điện thoại.',
    icon: ClipboardCheck,
  },
];

const IOS_APP_SPECS = [
  { label: 'Hệ điều hành', value: 'iOS 17.0 trở lên' },
  { label: 'Thiết bị hỗ trợ', value: 'iPhone' },
  { label: 'Dung lượng', value: '~38 MB' },
  { label: 'Bảo mật', value: 'Face ID · Mã hóa đầu cuối' },
];

export function AppGuidePage() {
  const [searchParams] = useSearchParams();
  const packageId = searchParams.get('packageId');
  const [pkg, setPkg] = useState<V2PublicPackage | null>(null);
  const [loading, setLoading] = useState(Boolean(packageId));
  const [unavailable, setUnavailable] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState(false);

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
        <section className="ft-ed-hero" aria-labelledby="ios-download-title">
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
                  <h1 id="ios-download-title" className="ft-ed-h1">
                    Tải ứng dụng FinTrust cho iOS
                  </h1>
                  <p className="ft-ed-lead">
                    Cài đặt FinTrust trên iPhone để xác thực danh tính, chấm
                    điểm sức khỏe tài chính, nộp hồ sơ vay và theo dõi tiến độ
                    giải ngân mọi lúc mọi nơi.
                  </p>
                </div>

                {/* Hành động tải xuống chính */}
                <div
                  className="ft-row ft-ed-hero-animate ft-ed-hero-animate--delay-1"
                  style={{ gap: 10, flexWrap: 'wrap' }}
                >
                  <button
                    type="button"
                    className="ft-ed-btn ft-ed-btn-emerald"
                    onClick={() => setDownloadNotice(true)}
                  >
                    <Download size={17} aria-hidden="true" />
                    Tải về cho iPhone (iOS)
                  </button>
                  <Link
                    to={pkg ? `/loans/${encodeURIComponent(pkg.id)}` : '/loans'}
                    className="ft-ed-btn ft-ed-btn-surface"
                  >
                    {pkg ? 'Xem lại gói đã chọn' : 'Xem danh mục gói vay'}
                    <ArrowRight
                      size={16}
                      className="ft-ed-icon-shift"
                      aria-hidden="true"
                    />
                  </Link>
                </div>

                {downloadNotice && (
                  <div className="ft-alert ft-alert-info" role="status">
                    <span>
                      Bản cài đặt <strong>FinTrust iOS</strong> đang phân phối
                      qua kênh TestFlight nội bộ. Mở camera iPhone quét mã QR ở
                      thẻ bên cạnh hoặc liên hệ quản trị viên để nhận liên kết
                      cài đặt trực tiếp.
                    </span>
                  </div>
                )}

                {/* Thông số ứng dụng iOS */}
                <div
                  className="ft-ed-surface-card ft-ed-hero-animate ft-ed-hero-animate--delay-1"
                  style={{ padding: 18 }}
                >
                  <div
                    className="ft-grid ft-grid-2"
                    style={{ gap: '12px 20px' }}
                  >
                    {IOS_APP_SPECS.map((spec) => (
                      <div key={spec.label}>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ed-muted)',
                            fontWeight: 600,
                          }}
                        >
                          {spec.label}
                        </div>
                        <strong
                          style={{
                            fontSize: '0.9375rem',
                            color: 'var(--ed-ink)',
                          }}
                        >
                          {spec.value}
                        </strong>
                      </div>
                    ))}
                  </div>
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
                          <p
                            className="ft-ed-pkg-org"
                            style={{ marginBottom: 3 }}
                          >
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

              {/* Thẻ tải ứng dụng & quét QR cho iPhone */}
              <aside
                className="ft-ed-phone-stage ft-ed-hero-animate ft-ed-hero-animate--delay-2"
                aria-label="Tải ứng dụng FinTrust trên iPhone"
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
                      style={{
                        padding: 18,
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 96,
                          height: 96,
                          borderRadius: 12,
                          background: '#f0fdf4',
                          border: '1px solid #bbf7d0',
                          display: 'grid',
                          placeItems: 'center',
                          color: 'var(--ed-emerald)',
                        }}
                        aria-hidden="true"
                      >
                        <QrCode size={58} strokeWidth={1.6} />
                      </div>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--ed-ink)' }}>
                        Quét bằng camera iPhone
                      </strong>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '0.8125rem',
                          color: 'var(--ed-muted)',
                          lineHeight: 1.5,
                        }}
                      >
                        Mở nhanh liên kết cài đặt FinTrust cho iOS 17+ trực tiếp
                        trên thiết bị của bạn.
                      </p>
                    </div>

                    {pkg && packageTitle ? (
                      <div
                        className="ft-ed-surface-card"
                        style={{ padding: 14, background: '#ffffff' }}
                      >
                        <p className="ft-ed-pkg-org" style={{ marginBottom: 4 }}>
                          {orgName ?? 'Tổ chức đã xác minh'}
                        </p>
                        <strong style={{ fontSize: '0.9375rem', display: 'block' }}>
                          {packageTitle}
                        </strong>
                        <div
                          className="tabular-nums"
                          style={{
                            fontSize: '1.125rem',
                            fontWeight: 700,
                            color: 'var(--ed-emerald)',
                            marginTop: 4,
                          }}
                        >
                          {formatRateValue(pkg.annualInterestPct)}%/năm ·{' '}
                          <span
                            style={{
                              fontSize: '0.78rem',
                              color: 'var(--ed-muted)',
                              fontWeight: 500,
                            }}
                          >
                            {REPAYMENT_SHORT_LABEL[pkg.repaymentMethod]}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="ft-ed-surface-card"
                        style={{ padding: 14, background: '#ffffff' }}
                      >
                        <div
                          className="ft-row"
                          style={{ gap: 7, fontWeight: 700, fontSize: '0.875rem' }}
                        >
                          <Lock
                            size={15}
                            color="var(--ed-emerald)"
                            aria-hidden="true"
                          />
                          An toàn &amp; minh bạch
                        </div>
                        <p
                          style={{
                            margin: '5px 0 0',
                            fontSize: '0.8125rem',
                            color: 'var(--ed-muted)',
                            lineHeight: 1.5,
                          }}
                        >
                          Đồng bộ trực tiếp với danh mục gói vay công khai và
                          xác thực bằng chứng nộp hồ sơ trên Stellar.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        {/* Section 2: Cài đặt và bắt đầu trong 3 bước */}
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
                Cài đặt và bắt đầu trong 3 bước
              </h2>
              <Link to="/loans" className="ft-ed-text-link">
                Chọn gói vay từ danh mục
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <ol
              className="ft-ed-cards-grid ft-ed-stagger-grid"
              style={{
                margin: 0,
                padding: 0,
                listStyle: 'none',
                counterReset: 'ios-step',
              }}
            >
              {IOS_INSTALL_STEPS.map(({ title, description, icon: Icon }) => (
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
