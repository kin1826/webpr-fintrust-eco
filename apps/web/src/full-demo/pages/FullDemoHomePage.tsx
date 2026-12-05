import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, LogIn, UserPlus } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { PasswordInput } from '../../components/PasswordInput';
import { ErrorState, LoadingState } from '../../components/StateBlocks';
import { OrgStatusBadge, RoleBadge } from '../../components/StatusBadge';
import { useLegacySession as useSession } from '../../services/LegacySessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type { DemoAccount } from '../../types/contracts';
import { FullDemoShell } from '../FullDemoShell';

export function FullDemoHomePage() {
  const { session, refreshSession, selectAccount } = useSession();
  const { pushToast } = useToast();

  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  // Registration form (POST /api/v1/auth/register)
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgKind, setOrgKind] = useState<'BANK' | 'FINANCE_COMPANY'>('BANK');
  const [regErrors, setRegErrors] = useState<Record<string, string>>({});
  const [registering, setRegistering] = useState(false);

  // Login form (POST /api/v1/auth/login)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountsError(null);
    const res = await apiClient.auth.listAccounts();
    if (!res.ok) {
      setAccountsError(res.error.message);
    } else {
      setAccounts(res.data);
    }
    setLoadingAccounts(false);
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setRegErrors({});
    setRegistering(true);
    const res = await apiClient.auth.register({
      kind: 'LENDER',
      displayName,
      email,
      password,
      organizationName: orgName,
      organizationKind: orgKind,
    });
    setRegistering(false);

    if (!res.ok) {
      setRegErrors(res.error.fieldErrors ?? {});
      pushToast(res.error.message, 'error');
      return;
    }

    await refreshSession();
    await loadAccounts();
    pushToast(
      `Đã đăng ký công ty "${res.data.organization?.name ?? orgName}" (${res.data.organization?.status ?? 'DRAFT'}).`,
      'success',
    );
    setDisplayName('');
    setEmail('');
    setPassword('');
    setOrgName('');
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    const res = await apiClient.auth.login({
      email: loginEmail,
      password: loginPassword,
      client: 'web',
    });
    setLoggingIn(false);

    if (!res.ok) {
      setLoginError(res.error.message);
      pushToast(res.error.message, 'error');
      return;
    }

    await refreshSession();
    pushToast(`Đã đăng nhập: ${res.data.session.displayName}`, 'success');
  };

  return (
    <FullDemoShell title="Phase 01–02: Đăng ký công ty & Đăng nhập (API)">
      <div className="ft-stack-lg">
        <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
          {/* Register Company Owner */}
          <form
            onSubmit={handleRegister}
            className="ft-card ft-card-pad ft-stack-md"
            noValidate
          >
            <div className="ft-row">
              <UserPlus
                size={19}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.1875rem' }}>
                Đăng ký Owner &amp; Tổ chức mới (<code>/auth/register</code>)
              </h2>
            </div>

            <FormField
              label="Tên người đại diện (Owner)"
              required
              error={regErrors.displayName}
            >
              {(props) => (
                <input
                  {...props}
                  className="ft-input"
                  placeholder="Vd: Trần Tín Nghĩa"
                  value={displayName}
                  disabled={registering}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Email demo (@example.invalid)"
              required
              error={regErrors.email}
            >
              {(props) => (
                <input
                  {...props}
                  type="email"
                  className="ft-input"
                  placeholder="owner@congtymoi.example.invalid"
                  value={email}
                  disabled={registering}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Mật khẩu demo (tối thiểu 8 ký tự)"
              required
              error={regErrors.password}
            >
              {(props) => (
                <PasswordInput
                  {...props}
                  autoComplete="new-password"
                  hasError={Boolean(regErrors.password)}
                  placeholder="••••••••"
                  value={password}
                  disabled={registering}
                  showLabel="Hiện mật khẩu đăng ký demo"
                  hideLabel="Ẩn mật khẩu đăng ký demo"
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Tên ngân hàng / công ty cho vay"
              required
              error={regErrors.organizationName}
            >
              {(props) => (
                <input
                  {...props}
                  className="ft-input"
                  placeholder="Vd: Ngân hàng Phương Nam Demo"
                  value={orgName}
                  disabled={registering}
                  onChange={(e) => setOrgName(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Loại hình"
              error={regErrors.organizationKind}
            >
              {(props) => (
                <select
                  {...props}
                  className="ft-select"
                  value={orgKind}
                  disabled={registering}
                  onChange={(e) =>
                    setOrgKind(e.target.value as 'BANK' | 'FINANCE_COMPANY')
                  }
                >
                  <option value="BANK">Ngân hàng</option>
                  <option value="FINANCE_COMPANY">Công ty tài chính</option>
                </select>
              )}
            </FormField>

            <Button type="submit" loading={registering}>
              Đăng ký &amp; Tạo tổ chức DRAFT
            </Button>
          </form>

          {/* Login + Quick Switcher */}
          <div className="ft-stack-md">
            <form
              onSubmit={handleLogin}
              className="ft-card ft-card-pad ft-stack-md"
              noValidate
            >
              <div className="ft-row">
                <LogIn
                  size={19}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.1875rem' }}>
                  Đăng nhập công ty (<code>/auth/login</code>)
                </h2>
              </div>

              <FormField label="Email tài khoản demo" required>
                {(props) => (
                  <input
                    {...props}
                    type="email"
                    className="ft-input"
                    placeholder="owner@congtymoi.example.invalid"
                    value={loginEmail}
                    disabled={loggingIn}
                    onChange={(e) => setLoginEmail(e.target.value)}
                  />
                )}
              </FormField>

              <FormField label="Mật khẩu" required error={loginError ?? undefined}>
                {(props) => (
                  <PasswordInput
                    {...props}
                    autoComplete="current-password"
                    hasError={Boolean(loginError)}
                    placeholder="Nhập mật khẩu demo"
                    value={loginPassword}
                    disabled={loggingIn}
                    showLabel="Hiện mật khẩu đăng nhập demo"
                    hideLabel="Ẩn mật khẩu đăng nhập demo"
                    onChange={(e) => setLoginPassword(e.target.value)}
                  />
                )}
              </FormField>

              <Button type="submit" variant="secondary" loading={loggingIn}>
                Đăng nhập phiên
              </Button>
            </form>

            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row">
                <Building2
                  size={19}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.1875rem' }}>
                  Hoặc chọn tài khoản seed (<code>/demo/sessions</code>)
                </h2>
              </div>

              {loadingAccounts ? (
                <LoadingState label="Đang tải danh sách tài khoản từ API..." />
              ) : accountsError ? (
                <ErrorState description={accountsError} onRetry={loadAccounts} />
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {accounts.map((u) => {
                    const active = session?.userId === u.userId;
                    return (
                      <li
                        key={u.userId}
                        style={{
                          padding: 12,
                          borderRadius: 'var(--ft-radius-sm)',
                          border: '1px solid var(--ft-border)',
                          backgroundColor: active
                            ? 'var(--ft-mint-soft)'
                            : 'var(--ft-bg)',
                        }}
                        className="ft-row-between"
                      >
                        <div className="ft-stack-sm" style={{ gap: 4 }}>
                          <div className="ft-row">
                            <strong>{u.displayName}</strong>
                            <RoleBadge role={u.role} />
                            {u.orgStatus && (
                              <OrgStatusBadge status={u.orgStatus} />
                            )}
                          </div>
                          <span
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--ft-text-muted)',
                            }}
                          >
                            {u.email} {u.orgName ? `• ${u.orgName}` : ''}
                          </span>
                        </div>

                        <Button
                          size="sm"
                          variant={active ? 'secondary' : 'outline'}
                          onClick={async () => {
                            const res = await selectAccount(u.userId, u.orgId);
                            if (!res.ok) {
                              pushToast(res.error.message, 'error');
                            } else {
                              pushToast(
                                `Đã chuyển phiên: ${res.data.displayName}`,
                                'success',
                              );
                            }
                          }}
                        >
                          {active ? 'Đang chọn' : 'Chọn'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>

        <section className="ft-card ft-card-pad ft-stack-sm">
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            Điều hướng theo luồng Phase 03–13
          </h2>
          <div className="ft-row">
            <Link
              to="/full-demo/lender/organization"
              className="ft-btn ft-btn-outline ft-btn-sm"
            >
              Phase 03: Tổ chức &amp; Xác minh
            </Link>
            <Link
              to="/full-demo/lender/staff"
              className="ft-btn ft-btn-outline ft-btn-sm"
            >
              Phase 04: Mời &amp; Quản lý Staff
            </Link>
            <Link
              to="/full-demo/lender/packages"
              className="ft-btn ft-btn-outline ft-btn-sm"
            >
              Phase 05: Tạo &amp; Công bố gói vay
            </Link>
            <Link
              to="/full-demo/admin/queue"
              className="ft-btn ft-btn-primary ft-btn-sm"
            >
              Phase 10–12: Hàng đợi Admin duyệt thủ công
            </Link>
            <Link
              to="/full-demo/lender/applications"
              className="ft-btn ft-btn-primary ft-btn-sm"
            >
              Phase 11–13: Ngân hàng xem báo cáo &amp; Giải ngân mô phỏng
            </Link>
          </div>
        </section>
      </div>
    </FullDemoShell>
  );
}
