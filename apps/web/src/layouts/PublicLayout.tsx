import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Search, Smartphone, UserCheck, X } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { homePathForRole } from '../services/v2AuthNavigation';
import { DemoDataBadge } from '../components/StatusBadge';
import { labelRole } from '../utils/format';

export function PublicLayout({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { session, signOut } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === '/';

  const portalPath = session ? homePathForRole(session.role) : '/login';

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    await signOut();
    pushToast('Đã đăng xuất an toàn.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <div
      className={isHome ? 'ft-public-layout--home' : undefined}
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <a className="skip-link" href="#main-content">
        Chuyển đến nội dung chính
      </a>

      <header className="ft-public-header">
        <div className="ft-container ft-public-header-inner">
          <div className="ft-row" style={{ gap: 12 }}>
            <Link to="/" className="ft-brand">
              <span className="ft-brand-mark" aria-hidden="true">
                F
              </span>
              <span>FinTrust</span>
            </Link>
            {!isHome && <DemoDataBadge />}
          </div>

          <nav className="ft-nav-links" aria-label="Điều hướng chính">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
            >
              Trang chủ
            </NavLink>
            <NavLink
              to="/loans"
              end
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
            >
              Gói vay
            </NavLink>
            <NavLink
              to="/lenders"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
            >
              Tổ chức cho vay
            </NavLink>
            <NavLink
              to="/app-guide"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
            >
              Hướng dẫn iOS
            </NavLink>
          </nav>

          <div className="ft-header-actions">
            {session ? (
              <>
                <Link
                  to={portalPath}
                  className="ft-btn ft-btn-outline ft-btn-sm"
                >
                  <UserCheck size={16} aria-hidden="true" />
                  {session.role === 'PLATFORM_ADMIN'
                    ? 'Cổng Admin'
                    : session.role === 'BORROWER'
                      ? 'Tài khoản'
                      : 'Cổng Tổ chức'}
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                >
                  <LogOut size={15} aria-hidden="true" />
                  Đăng xuất
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="ft-btn ft-btn-outline ft-btn-sm">
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                >
                  Đăng ký tổ chức
                </Link>
              </>
            )}
            <Link to="/loans" className="ft-btn ft-btn-primary ft-btn-sm">
              <Search size={16} aria-hidden="true" />
              Tìm gói vay
            </Link>
          </div>

          <button
            type="button"
            className="ft-btn ft-btn-outline ft-btn-sm ft-mobile-menu-btn"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu điều hướng'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? (
              <X size={18} aria-hidden="true" />
            ) : (
              <Menu size={18} aria-hidden="true" />
            )}
            Menu
          </button>
        </div>

        {mobileMenuOpen && (
          <nav className="ft-mobile-nav-panel" aria-label="Menu di động">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Trang chủ
            </NavLink>
            <NavLink
              to="/loans"
              end
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Thị trường gói vay
            </NavLink>
            <NavLink
              to="/loans/compare"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              So sánh gói vay
            </NavLink>
            <NavLink
              to="/lenders"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Danh bạ tổ chức cho vay
            </NavLink>
            <NavLink
              to="/app-guide"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Hướng dẫn mở ứng dụng iOS
            </NavLink>
            {session ? (
              <>
                <Link
                  to={portalPath}
                  className="ft-btn ft-btn-outline ft-btn-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Vào không gian ({labelRole(session.role)})
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="ft-btn ft-btn-outline ft-btn-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Đăng ký chủ tổ chức
                </Link>
              </>
            )}
            <Link
              to="/loans"
              className="ft-btn ft-btn-primary ft-btn-sm"
              onClick={() => setMobileMenuOpen(false)}
            >
              Tìm gói vay ngay
            </Link>
          </nav>
        )}
      </header>

      <main id="main-content" style={{ flex: 1 }}>
        {children}
      </main>

      <footer className="ft-public-footer">
        <div className="ft-container">
          <div className="ft-grid ft-grid-3" style={{ gap: 24 }}>
            <div className="ft-stack-sm">
              <div className="ft-row" style={{ gap: 10 }}>
                <span className="ft-brand-mark" aria-hidden="true">
                  F
                </span>
                <strong style={{ fontSize: '1.125rem' }}>FinTrust</strong>
              </div>
              <p style={{ margin: 0, color: '#cbd5e1', fontSize: '0.875rem' }}>
                {isHome
                  ? 'Nền tảng minh bạch kết nối gói vay giữa khách hàng và các tổ chức cho vay đã được xác minh.'
                  : 'Nền tảng minh bạch kết nối gói vay giữa khách hàng và tổ chức tài chính. Toàn bộ số liệu, tổ chức và hồ sơ đều là dữ liệu tổng hợp phục vụ trình diễn.'}
              </p>
            </div>

            <div className="ft-stack-sm">
              <strong>Điều hướng nhanh</strong>
              <Link to="/loans">Thị trường gói vay</Link>
              <Link to="/loans/compare">So sánh gói vay</Link>
              <Link to="/lenders">Danh bạ tổ chức cho vay</Link>
              <Link to="/app-guide">
                <span className="ft-row" style={{ gap: 6 }}>
                  <Smartphone size={15} aria-hidden="true" />
                  Hướng dẫn mở app iOS
                </span>
              </Link>
              {session ? (
                <Link to={portalPath}>Không gian làm việc</Link>
              ) : (
                <>
                  <Link to="/login">Đăng nhập tổ chức / Quản trị</Link>
                  <Link to="/register">Đăng ký chủ tổ chức</Link>
                </>
              )}
            </div>

            <div className="ft-stack-sm">
              <strong>{isHome ? 'Lưu ý tham khảo' : 'Lưu ý bản trình diễn'}</strong>
              <p style={{ margin: 0, color: '#cbd5e1', fontSize: '0.875rem' }}>
                {isHome
                  ? 'Công cụ ước tính chỉ phục vụ tham khảo theo lãi suất cố định trên dư nợ giảm dần, không phải cam kết cấp tín dụng.'
                  : 'Công cụ ước tính chỉ phục vụ minh họa theo lãi suất cố định trên dư nợ giảm dần, không phải cam kết cấp tín dụng.'}
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
