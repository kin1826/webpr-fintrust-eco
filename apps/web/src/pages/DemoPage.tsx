import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  LogOut,
  RotateCcw,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import { useLegacySession as useSession } from '../services/LegacySessionContext';
import { useCompare } from '../context/CompareContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  RoleBadge,
} from '../components/StatusBadge';

export function DemoPage() {
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { session, signOut, resetDemo } = useSession();
  const { clearCompare } = useCompare();
  const { pushToast } = useToast();
  const location = useLocation();

  const redirectState = location.state as
    | { from?: string; notice?: string }
    | null;

  const handleSignOut = async () => {
    await signOut();
    pushToast('Đã thoát phiên làm việc, trở về chế độ Khách.', 'info');
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    const res = await resetDemo();
    setResetting(false);
    setResetDialogOpen(false);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    clearCompare();
    pushToast('Đã khôi phục toàn bộ dữ liệu mẫu về trạng thái ban đầu.', 'success');
  };


  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
                Môi trường dùng thử
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Đăng nhập để vào cổng tổ chức hoặc cổng quản trị. Người vay sử dụng ứng dụng iOS.
              </p>
            </div>
            <Link to="/full-demo" className="ft-btn ft-btn-primary ft-btn-sm">
              Mở demo đăng ký đến giải ngân
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          {redirectState?.notice && !session && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>{redirectState.notice}</span>
            </div>
          )}

          {!session && (
            <Link to="/login" className="ft-btn ft-btn-outline ft-btn-sm">Đăng nhập</Link>
          )}

          {/* Active Session Banner */}
          {session && (
            <section
              className="ft-card ft-card-pad"
              style={{
                borderColor: 'var(--ft-success-border)',
                backgroundColor: 'var(--ft-mint-soft)',
              }}
              aria-label="Phiên đang hoạt động"
            >
              <div className="ft-row-between">
                <div className="ft-stack-sm" style={{ gap: 6 }}>
                  <div className="ft-row">
                    <UserCheck
                      size={18}
                      color="var(--ft-primary)"
                      aria-hidden="true"
                    />
                    <strong>Phiên hiện tại: {session.displayName}</strong>
                    <RoleBadge role={session.role} />
                  </div>
                  <span
                    style={{
                      fontSize: '0.875rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    Mã người dùng: <code>{session.userId}</code>
                    {session.orgId ? (
                      <>
                        {' '}
                        • Tổ chức: <code>{session.orgId}</code>
                      </>
                    ) : null}
                  </span>
                </div>

                <div className="ft-row">
                  <Link
                    to={
                      session.role === 'PLATFORM_ADMIN' ? '/admin' : '/lender'
                    }
                    className="ft-btn ft-btn-primary ft-btn-sm"
                  >
                    Vào Portal
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSignOut}
                  >
                    <LogOut size={15} aria-hidden="true" />
                    Đăng xuất
                  </Button>
                </div>
              </div>
            </section>
          )}

          {/* Borrower Note + Reset Demo Data */}
          <div className="ft-grid ft-grid-2">
            <section className="ft-card ft-card-pad ft-stack-sm">
              <div className="ft-row">
                <Smartphone
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Phiên Người vay (Borrower)
                </h2>
              </div>
              <p
                style={{
                  margin: 0,
                  color: 'var(--ft-text-secondary)',
                  fontSize: '0.9375rem',
                }}
              >
                Người vay có thể đăng nhập trên iOS để gửi và theo dõi hồ sơ vay.
              </p>
              <div>
                <Link
                  to="/app-guide"
                  className="ft-btn ft-btn-outline ft-btn-sm"
                >
                  Xem hướng dẫn mở iOS
                </Link>
              </div>
            </section>

            <section
              className="ft-card ft-card-pad ft-stack-sm"
              style={{ borderColor: 'var(--ft-danger-border)' }}
            >
              <div className="ft-row">
                <RotateCcw
                  size={18}
                  color="var(--ft-danger-text)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Khôi phục dữ liệu mẫu (Reset Demo Data)
                </h2>
              </div>
              <p
                style={{
                  margin: 0,
                  color: 'var(--ft-text-secondary)',
                  fontSize: '0.9375rem',
                }}
              >
                Đưa toàn bộ tổ chức, gói vay và hồ sơ mẫu về trạng thái ban
                đầu, đồng thời đăng xuất phiên hiện tại và xóa khay so sánh.
              </p>
              <div className="ft-row-between">
                {session?.role !== 'PLATFORM_ADMIN' && (
                  <span
                    style={{
                      fontSize: '0.8125rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Chỉ khả dụng khi đăng nhập với vai trò Platform Admin.
                  </span>
                )}
                <Button
                  variant="danger"
                  size="sm"
                  disabled={session?.role !== 'PLATFORM_ADMIN'}
                  onClick={() => setResetDialogOpen(true)}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Reset Demo Data
                </Button>
              </div>
            </section>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={resetDialogOpen}
        title="Xác nhận khôi phục dữ liệu mẫu?"
        description="Hành động này sẽ xóa toàn bộ thay đổi tạm thời trên bản demo, khôi phục bộ seed ban đầu, xóa khay so sánh và đăng xuất phiên hiện tại."
        confirmLabel="Khôi phục ngay"
        confirmVariant="danger"
        loading={resetting}
        onConfirm={handleConfirmReset}
        onCancel={() => setResetDialogOpen(false)}
      />
    </PublicLayout>
  );
}
