import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Download, LogOut, Menu, Scale, Smartphone, UserCheck, X } from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import {
  EditorialBackdrop,
  resetEditorialPointer,
  trackEditorialPointer,
} from '../components/EditorialBackdrop';
import { homePathForRole } from '../services/v2AuthNavigation';
import { formatCleanPersonName } from '../utils/displayText';
import { labelRole } from '../utils/format';

export function PublicLayout({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { session, signOut } = useSession();
  const { selectedIds } = useCompare();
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
      className={
        isHome ? 'ft-public-layout--home' : 'ft-public-layout--editorial'
      }
      onPointerMove={isHome ? undefined : trackEditorialPointer}
      onPointerLeave={isHome ? undefined : resetEditorialPointer}
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {!isHome && <EditorialBackdrop />}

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
              to="/loans/compare"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span>So sánh</span>
              {selectedIds.length > 0 && (
                <span
                  className="ft-ed-nav-count"
                  aria-label={`${selectedIds.length} gói đã chọn`}
                >
                  {selectedIds.length}
                </span>
              )}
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
              Tải ứng dụng iOS
            </NavLink>
          </nav>

          <div className="ft-header-actions">
            {session ? (
              <>
                <Link
                  to={portalPath}
                  className="ft-btn ft-btn-outline ft-btn-sm"
                  title={formatCleanPersonName(session.displayName)}
                >
                  <UserCheck size={16} aria-hidden="true" />
                  {session.role === 'PLATFORM_ADMIN'
                    ? 'Cổng Quản trị'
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
                <Link
                  to="/register"
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                >
                  Đăng ký tổ chức
                </Link>
                <Link
                  to="/app-guide"
                  className="ft-btn ft-btn-primary ft-btn-sm"
                >
                  <Download size={16} aria-hidden="true" />
                  Tải xuống
                </Link>
              </>
            )}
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
              Danh mục gói vay
            </NavLink>
            <NavLink
              to="/loans/compare"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              <Scale size={16} aria-hidden="true" />
              <span>So sánh gói vay</span>
              {selectedIds.length > 0 && (
                <span className="ft-ed-nav-count">{selectedIds.length}</span>
              )}
            </NavLink>
            <NavLink
              to="/lenders"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Tổ chức cho vay
            </NavLink>
            <NavLink
              to="/app-guide"
              className={({ isActive }) =>
                `ft-nav-link ${isActive ? 'active' : ''}`
              }
              onClick={() => setMobileMenuOpen(false)}
            >
              Tải ứng dụng iOS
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
                  to="/register"
                  className="ft-btn ft-btn-ghost ft-btn-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Đăng ký tổ chức
                </Link>
                <Link
                  to="/app-guide"
                  className="ft-btn ft-btn-primary ft-btn-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Download size={16} aria-hidden="true" />
                  Tải xuống
                </Link>
              </>
            )}
          </nav>
        )}
      </header>

      <main id="main-content" style={{ flex: 1 }}>
        {children}
      </main>

      <footer className="ft-public-footer">
        <div className="ft-container">
          <div className="ft-public-footer-grid">
            <div className="ft-stack-sm">
              <div className="ft-row" style={{ gap: 10 }}>
                <span className="ft-brand-mark" aria-hidden="true">
                  F
                </span>
                <strong style={{ fontSize: '1.125rem' }}>FinTrust</strong>
              </div>
              <p style={{ margin: 0, fontSize: '0.875rem' }}>
                Nền tảng minh bạch kết nối gói vay giữa khách hàng và các tổ
                chức cho vay đã được xác minh.
              </p>
            </div>

            <nav className="ft-stack-sm" aria-label="Sản phẩm">
              <strong>Sản phẩm</strong>
              <Link to="/loans">Danh mục gói vay</Link>
              <Link to="/loans/compare">So sánh gói vay</Link>
              <Link to="/lenders">Tổ chức cho vay</Link>
              <Link to="/app-guide">
                <span className="ft-row" style={{ gap: 6 }}>
                  <Smartphone size={15} aria-hidden="true" />
                  Hướng dẫn ứng dụng iOS
                </span>
              </Link>
              {session ? (
                <Link to={portalPath}>Không gian làm việc</Link>
              ) : (
                <>
                  <Link to="/login">Đăng nhập tổ chức &amp; quản trị</Link>
                  <Link to="/register">Đăng ký tổ chức cho vay</Link>
                </>
              )}
            </nav>

            <nav className="ft-stack-sm" aria-label="Về FinTrust">
              <strong>Về FinTrust</strong>
              <a href="/#home-ecosystem">Giới thiệu FinTrust</a>
              <a href="/#home-team">Đội ngũ phát triển</a>
              <a href="/#home-technology">Công nghệ nền tảng</a>
              <Link to="/register">Trở thành đối tác</Link>
            </nav>

            <nav className="ft-stack-sm" aria-label="Hỗ trợ">
              <strong>Hỗ trợ</strong>
              <a href="/#home-faq-title">Câu hỏi thường gặp</a>
              <Link to="/app-guide">Hướng dẫn sử dụng</Link>
              <a href="/#home-contact">Thông tin hỗ trợ</a>
            </nav>
          </div>
          <div className="ft-public-footer-note">
            <small>© {new Date().getFullYear()} FinTrust.</small>
            <div>
              <strong>Lưu ý tham khảo</strong>
              <p>
                Kết quả ước tính theo lãi suất và phương thức trả nợ đã chọn.
                Tổ chức cho vay quyết định việc cấp tín dụng và điều kiện áp dụng.
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
