import { Link } from 'react-router-dom';
import { Home, LogIn, Search } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';

export function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" aria-labelledby="not-found-title">
          <div className="ft-container" style={{ maxWidth: 600 }}>
            <div
              className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate"
              style={{
                textAlign: 'center',
                alignItems: 'center',
                paddingBlock: 42,
              }}
            >
              <span
                className="tabular-nums"
                style={{
                  fontSize: '3.25rem',
                  fontWeight: 700,
                  letterSpacing: '-0.05em',
                  color: 'var(--ed-emerald)',
                  lineHeight: 1,
                }}
              >
                404
              </span>
              <h1 id="not-found-title" className="ft-ed-h2">
                Không tìm thấy trang bạn yêu cầu
              </h1>
              <p
                style={{
                  margin: 0,
                  color: 'var(--ed-muted)',
                  maxWidth: 420,
                  lineHeight: 1.6,
                }}
              >
                Đường dẫn không tồn tại hoặc nội dung không còn mở truy cập công
                khai.
              </p>
              <div
                className="ft-row"
                style={{ justifyContent: 'center', gap: 10, marginTop: 8 }}
              >
                <Link to="/" className="ft-ed-btn ft-ed-btn-emerald">
                  <Home size={16} aria-hidden="true" />
                  Về trang chủ
                </Link>
                <Link to="/loans" className="ft-ed-btn ft-ed-btn-surface">
                  <Search size={16} aria-hidden="true" />
                  Xem danh mục gói vay
                </Link>
                <Link to="/login" className="ft-ed-btn ft-ed-btn-ghost">
                  <LogIn size={16} aria-hidden="true" />
                  Đăng nhập
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
