import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import { apiClient, DATA_SOURCE_MODE } from '../services/apiClient';
import { useSession } from '../context/SessionContext';
import { useCompare } from '../context/CompareContext';
import { useToast } from '../context/ToastContext';
import type { DemoAccount } from '../types/contracts';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  OrgStatusBadge,
  RoleBadge,
} from '../components/StatusBadge';
import { ErrorState, LoadingState } from '../components/StateBlocks';

export function DemoPage() {
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { session, selectAccount, signOut, resetDemo } = useSession();
  const { clearCompare } = useCompare();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const redirectState = location.state as
    | { from?: string; notice?: string }
    | null;

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.auth.listAccounts();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setAccounts(res.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const handleSelect = async (acc: DemoAccount) => {
    setSelectingId(acc.userId);
    const res = await selectAccount(acc.userId, acc.orgId);
    setSelectingId(null);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    pushToast(`Đã chuyển sang phiên: ${res.data.displayName}`, 'success');
    if (res.data.role === 'PLATFORM_ADMIN') {
      navigate('/admin');
    } else {
      navigate('/lender');
    }
  };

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
    await loadAccounts();
  };

  const adminAccounts = accounts.filter((a) => a.role === 'PLATFORM_ADMIN');
  const lenderAccounts = accounts.filter((a) => a.role !== 'PLATFORM_ADMIN');

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32 }}>
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
                Chọn phiên nhân sự Demo
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Chuyển nhanh giữa các vai trò Lender (Owner, Manager, Staff) và
                Platform Admin. Tài khoản Người vay nằm trên ứng dụng iOS.
              </p>
            </div>
            <Link to="/" className="ft-btn ft-btn-outline ft-btn-sm">
              Quay về Public
            </Link>
          </div>

          {DATA_SOURCE_MODE === 'PREVIEW_FIXTURE' && (
            <div className="ft-alert ft-alert-info">
              <span>
                <strong>Đang dùng Preview Fixture cục bộ:</strong> Các thay đổi
                trong Portal được lưu tạm theo tab trình duyệt để kiểm thử UI
                trước khi nối API P0 từ Codex.
              </span>
            </div>
          )}

          {redirectState?.notice && !session && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>{redirectState.notice}</span>
            </div>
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

          {loading ? (
            <LoadingState label="Đang tải danh sách tài khoản demo..." />
          ) : error ? (
            <ErrorState description={error} onRetry={loadAccounts} />
          ) : (
            <div className="ft-stack-lg">
              {/* Admin Accounts */}
              <section className="ft-stack-md">
                <div className="ft-row">
                  <ShieldCheck
                    size={20}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                    Quản trị nền tảng (Platform Admin)
                  </h2>
                </div>
                <div className="ft-grid ft-grid-2">
                  {adminAccounts.map((acc) => {
                    const isCurrent = session?.userId === acc.userId;
                    return (
                      <article
                        key={acc.userId}
                        className="ft-card ft-card-pad ft-stack-sm"
                      >
                        <div className="ft-row-between">
                          <strong>{acc.displayName}</strong>
                          <RoleBadge role={acc.role} />
                        </div>
                        <span
                          style={{
                            fontSize: '0.875rem',
                            color: 'var(--ft-text-secondary)',
                          }}
                        >
                          {acc.email}
                        </span>
                        <div
                          className="ft-row-between"
                          style={{ marginTop: 8 }}
                        >
                          <span
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--ft-text-muted)',
                            }}
                          >
                            Duyệt / khóa tổ chức, Reset Demo Data
                          </span>
                          <Button
                            size="sm"
                            variant={isCurrent ? 'secondary' : 'primary'}
                            loading={selectingId === acc.userId}
                            disabled={!acc.selectable}
                            onClick={() => handleSelect(acc)}
                          >
                            {isCurrent ? 'Đang dùng (Vào Admin)' : 'Chọn phiên'}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              {/* Lender Accounts */}
              <section className="ft-stack-md">
                <div className="ft-row">
                  <Building2
                    size={20}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                    Nhân sự Tổ chức cho vay (Lender)
                  </h2>
                </div>
                <div className="ft-grid ft-grid-3">
                  {lenderAccounts.map((acc) => {
                    const isCurrent = session?.userId === acc.userId;
                    return (
                      <article
                        key={`${acc.userId}-${acc.orgId}`}
                        className="ft-card ft-card-pad ft-stack-sm"
                        style={{
                          justifyContent: 'space-between',
                        }}
                      >
                        <div className="ft-stack-sm">
                          <div className="ft-row-between">
                            <strong>{acc.orgName ?? acc.orgId}</strong>
                            {acc.orgStatus && (
                              <OrgStatusBadge status={acc.orgStatus} />
                            )}
                          </div>
                          <div>{acc.displayName}</div>
                          <span
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--ft-text-muted)',
                            }}
                          >
                            {acc.email}
                          </span>
                          <div>
                            <RoleBadge role={acc.role} />
                          </div>
                        </div>

                        <div style={{ paddingTop: 10 }}>
                          <Button
                            size="sm"
                            variant={isCurrent ? 'secondary' : 'primary'}
                            style={{ width: '100%' }}
                            loading={selectingId === acc.userId}
                            disabled={!acc.selectable}
                            onClick={() => handleSelect(acc)}
                          >
                            {isCurrent
                              ? 'Đang dùng (Vào Lender)'
                              : 'Chọn tài khoản này'}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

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
                    Tài khoản Người vay (An, Bình) chỉ khả dụng trên ứng dụng
                    iOS demo để gửi và theo dõi hồ sơ vay.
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
                        Chỉ khả dụng khi đang chọn phiên Platform Admin.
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
          )}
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
