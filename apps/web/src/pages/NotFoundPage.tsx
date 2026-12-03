import { Link } from 'react-router-dom';
import { Home, Search } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';

export function NotFoundPage() {
  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 64 }}>
        <div
          className="ft-card ft-card-pad ft-stack-md"
          style={{
            maxWidth: 560,
            margin: '0 auto',
            textAlign: 'center',
            alignItems: 'center',
          }}
        >
          <span
            style={{
              fontSize: '2.5rem',
              fontWeight: 700,
              color: 'var(--ft-primary)',
            }}
          >
            404
          </span>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
            Không tìm thấy trang bạn yêu cầu
          </h1>
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Đường dẫn không tồn tại hoặc tài nguyên không thuộc phạm vi công
            khai hiện tại.
          </p>
          <div className="ft-row" style={{ justifyContent: 'center' }}>
            <Link to="/" className="ft-btn ft-btn-primary">
              <Home size={16} aria-hidden="true" />
              Về trang chủ
            </Link>
            <Link to="/loans" className="ft-btn ft-btn-outline">
              <Search size={16} aria-hidden="true" />
              Tìm gói vay
            </Link>
            <Link to="/demo" className="ft-btn ft-btn-ghost">
              Chọn phiên demo
            </Link>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
