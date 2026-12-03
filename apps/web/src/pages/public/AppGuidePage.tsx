import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Laptop,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { PublicLayout } from '../../layouts/PublicLayout';
import { apiClient } from '../../services/apiClient';
import type { PublicPackage } from '../../types/contracts';
import { formatAnnualRate, formatCompactVnd } from '../../utils/format';
import { LoadingState } from '../../components/StateBlocks';

export function AppGuidePage() {
  const [searchParams] = useSearchParams();
  const packageId = searchParams.get('packageId');
  const [pkg, setPkg] = useState<PublicPackage | null>(null);
  const [loading, setLoading] = useState(Boolean(packageId));
  const [unavailableMsg, setUnavailableMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!packageId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setUnavailableMsg(null);
    void apiClient.public.getPackage(packageId).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setPkg(res.data);
      } else {
        setPkg(null);
        setUnavailableMsg(res.error.message);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [packageId]);

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg" style={{ maxWidth: 840 }}>
          <div>
            <Link
              to={pkg ? `/loans/${pkg.id}` : '/loans'}
              className="ft-btn ft-btn-ghost ft-btn-sm"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {pkg ? 'Quay lại chi tiết gói vay' : 'Quay lại Marketplace'}
            </Link>
          </div>

          <div className="ft-stack-sm">
            <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
              Hướng dẫn gửi hồ sơ trên ứng dụng iOS demo
            </h1>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              Trong phiên bản FinTrust v0.1, khách hàng tìm và ước tính gói vay
              trên Web, sau đó mở ứng dụng iOS (SwiftUI) qua Xcode Simulator để
              chọn hồ sơ người vay giả lập và nộp đơn.
            </p>
          </div>

          {loading ? (
            <LoadingState label="Đang kiểm tra thông tin gói vay đã chọn..." />
          ) : pkg ? (
            <section
              className="ft-card ft-card-pad ft-stack-sm"
              style={{
                borderColor: 'var(--ft-success-border)',
                backgroundColor: 'var(--ft-mint-soft)',
              }}
              aria-label="Ngữ cảnh gói vay đang chọn"
            >
              <div className="ft-row">
                <CheckCircle2
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <strong>Gói vay đang giữ ngữ cảnh</strong>
              </div>
              <div className="ft-row-between">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1.125rem' }}>
                    {pkg.name}
                  </div>
                  <div
                    style={{
                      fontSize: '0.9375rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    Tổ chức: {pkg.organization.name} • Mã gói:{' '}
                    <code>{pkg.id}</code>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div
                    className="tabular-nums"
                    style={{ fontWeight: 700, color: 'var(--ft-primary)' }}
                  >
                    {formatAnnualRate(pkg.terms.annualRateBps)}
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: '0.875rem' }}
                  >
                    {formatCompactVnd(pkg.terms.minAmountVnd)} –{' '}
                    {formatCompactVnd(pkg.terms.maxAmountVnd)}
                  </div>
                </div>
              </div>
            </section>
          ) : packageId && unavailableMsg ? (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>
                Gói vay <code>{packageId}</code> hiện không còn công khai (
                {unavailableMsg}). Bạn vẫn có thể mở ứng dụng iOS để chọn gói
                khả dụng khác.
              </span>
            </div>
          ) : null}

          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row">
              <Laptop size={20} color="var(--ft-primary)" aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                Các bước chạy bản iOS demo bằng Xcode Simulator
              </h2>
            </div>

            <ol
              style={{
                margin: 0,
                paddingLeft: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <li>
                <strong>Khởi động API dùng chung (cổng 4000):</strong> Đảm bảo
                backend demo chạy tại <code>http://127.0.0.1:4000/api/v1</code>{' '}
                để Web và iOS đọc cùng nguồn dữ liệu.
              </li>
              <li>
                <strong>Mở project Xcode:</strong> Mở tệp{' '}
                <code>apps/ios/FinTrust.xcodeproj</code> bằng Xcode (khuyến nghị
                Xcode 26+ cho Liquid Glass hoặc runtime iOS 17–18 cho giao diện
                chuẩn).
              </li>
              <li>
                <strong>Chọn scheme và Simulator:</strong> Chọn scheme{' '}
                <code>FinTrust</code>, chọn thiết bị iPhone Simulator và nhấn{' '}
                <strong>Run (⌘R)</strong>.
              </li>
              <li>
                <strong>Chọn tài khoản Người vay giả lập &amp; gửi hồ sơ:</strong>{' '}
                Chọn hồ sơ Borrower mẫu, tìm gói{' '}
                {pkg ? (
                  <strong>“{pkg.name}”</strong>
                ) : (
                  'bạn đã chọn trên Web'
                )}
                , nhập số tiền và kỳ hạn rồi bấm gửi để nhận mã hồ sơ.
              </li>
              <li>
                <strong>Theo dõi trên Web Portal:</strong> Quay lại trang{' '}
                <Link to="/demo">Chọn phiên demo</Link>, đăng nhập vai trò
                Owner/Manager của tổ chức tương ứng và mở{' '}
                <strong>Hồ sơ vay</strong> để thấy đơn vừa gửi từ iOS.
              </li>
            </ol>

            <div
              className="ft-alert ft-alert-info"
              style={{ alignItems: 'center' }}
            >
              <Terminal size={18} aria-hidden="true" />
              <span style={{ fontSize: '0.875rem' }}>
                Mẹo trình diễn: Đặt cửa sổ trình duyệt Web bên cạnh iPhone
                Simulator để xem đồng bộ gói công khai và mã hồ sơ ngay lập tức
                khi tích hợp API.
              </span>
            </div>

            <div className="ft-row">
              <Link to="/loans" className="ft-btn ft-btn-outline">
                <Smartphone size={17} aria-hidden="true" />
                Xem thêm gói vay khác
              </Link>
              <Link to="/demo" className="ft-btn ft-btn-primary">
                Chuyển sang Portal Lender / Admin
              </Link>
            </div>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
