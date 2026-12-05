import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { LoadingState } from '../../components/StateBlocks';
import { OrgStatusBadge, RoleBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { v2AuthClient } from '../../services/v2AuthClient';
import { resolvePostLoginPath } from '../../services/v2AuthNavigation';
import {
  normalizeGmail,
  validateV2Credentials,
} from '../../services/v2AuthValidation';
import { PublicLayout } from '../../layouts/PublicLayout';

interface LoginRedirectState {
  from?: string;
  notice?: string;
  prefillEmail?: string;
}

export function LoginPage() {
  const {
    session,
    loading,
    authMode,
    sessionNotice,
    sessionError,
    sampleAccounts,
    login,
    clearSessionNotice,
  } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectState = (location.state as LoginRedirectState | null) ?? null;

  const [email, setEmail] = useState(redirectState?.prefillEmail ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [apiHealthState, setApiHealthState] = useState<
    'idle' | 'ok' | 'unavailable'
  >('idle');

  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (redirectState?.prefillEmail) {
      setEmail(redirectState.prefillEmail);
    }
  }, [redirectState?.prefillEmail]);

  useEffect(() => {
    if (authMode !== 'api') return;
    let active = true;
    void v2AuthClient.health().then((res) => {
      if (!active) return;
      setApiHealthState(res.ok ? 'ok' : 'unavailable');
    });
    return () => {
      active = false;
    };
  }, [authMode]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="ft-container" style={{ paddingTop: 48 }}>
          <LoadingState label="Đang kiểm tra phiên đăng nhập..." />
        </div>
      </PublicLayout>
    );
  }

  if (session) {
    return (
      <Navigate
        to={resolvePostLoginPath(session.role, redirectState?.from)}
        replace
      />
    );
  }

  const normalizedEmail = normalizeGmail(email);
  const bannerNotice = redirectState?.notice || sessionNotice;

  const handleSelectSampleEmail = (sampleEmail: string) => {
    clearSessionNotice();
    setEmail(sampleEmail);
    setFieldErrors((prev) => {
      if (!prev.email) return prev;
      const next = { ...prev };
      delete next.email;
      return next;
    });
    setSubmitError(null);
    window.requestAnimationFrame(() => {
      passwordInputRef.current?.focus();
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    setSubmitError(null);

    const validationErrors = validateV2Credentials(email, password);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      if (validationErrors.email) {
        emailInputRef.current?.focus();
      } else if (validationErrors.password) {
        passwordInputRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    const res = await login({
      email: normalizeGmail(email),
      password,
    });
    setSubmitting(false);

    if (!res.ok) {
      if (res.error.fieldErrors) {
        setFieldErrors(res.error.fieldErrors);
      }
      setSubmitError(res.error.message);
      return;
    }

    setPassword('');
    const destination = resolvePostLoginPath(
      res.data.session.role,
      redirectState?.from,
    );
    pushToast(`Đăng nhập thành công: ${res.data.session.displayName}`, 'success');
    navigate(destination, { replace: true });
  };

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
                Đăng nhập FinTrust
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Đăng nhập bằng địa chỉ Gmail và mật khẩu FinTrust để truy cập
                đúng không gian theo vai trò tài khoản của bạn.
              </p>
            </div>
            <Link to="/register" className="ft-btn ft-btn-outline ft-btn-sm">
              Đăng ký tổ chức cho vay
            </Link>
          </div>

          {bannerNotice && (
            <div className="ft-alert ft-alert-warning" role="status">
              <span>{bannerNotice}</span>
            </div>
          )}

          {sessionError && (
            <div className="ft-alert ft-alert-danger" role="alert">
              <span>{sessionError}</span>
            </div>
          )}

          <div
            className="ft-grid ft-grid-2"
            style={{ alignItems: 'start', gap: 24 }}
          >
            {/* Main Login Form */}
            <section
              className="ft-card ft-card-pad ft-stack-md"
              aria-labelledby="login-form-heading"
            >
              <div className="ft-row-between">
                <div className="ft-row" style={{ gap: 8 }}>
                  <LogIn
                    size={20}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2
                    id="login-form-heading"
                    style={{ margin: 0, fontSize: '1.25rem' }}
                  >
                    Thông tin đăng nhập
                  </h2>
                </div>
                <span
                  className={`ft-badge ${
                    authMode === 'api'
                      ? apiHealthState === 'unavailable'
                        ? 'ft-badge-danger'
                        : 'ft-badge-info'
                      : 'ft-badge-demo'
                  }`}
                >
                  {authMode === 'api'
                    ? apiHealthState === 'ok'
                      ? 'API PostgreSQL đã kết nối'
                      : apiHealthState === 'unavailable'
                        ? 'Chưa kết nối được API Auth'
                        : 'API Auth PostgreSQL'
                    : 'Chế độ Fixture hợp đồng'}
                </span>
              </div>

              {submitError && (
                <div className="ft-alert ft-alert-danger" role="alert">
                  <span>{submitError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="ft-stack-md" noValidate>
                <FormField
                  label="Địa chỉ Gmail"
                  required
                  helpText="Chỉ sử dụng địa chỉ @gmail.com đã đăng ký hoặc tài khoản mẫu."
                  error={fieldErrors.email}
                >
                  {(fieldProps) => (
                    <input
                      {...fieldProps}
                      ref={emailInputRef}
                      type="email"
                      inputMode="email"
                      autoComplete="username"
                      className={`ft-input ${fieldErrors.email ? 'error' : ''}`}
                      placeholder="ten.tai.khoan@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Mật khẩu FinTrust"
                  required
                  helpText="Độ dài từ 12 đến 128 ký tự. Không gửi OTP trong bản trình diễn."
                  error={fieldErrors.password}
                >
                  {(fieldProps) => (
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                      }}
                    >
                      <input
                        {...fieldProps}
                        ref={passwordInputRef}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        className={`ft-input ${
                          fieldErrors.password ? 'error' : ''
                        }`}
                        style={{ flex: 1 }}
                        placeholder="Nhập mật khẩu FinTrust"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="ft-btn ft-btn-outline"
                        style={{ minWidth: 44, minHeight: 44, paddingInline: 12 }}
                        aria-label={
                          showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'
                        }
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? (
                          <EyeOff size={18} aria-hidden="true" />
                        ) : (
                          <Eye size={18} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </FormField>

                <div className="ft-row-between" style={{ gap: 12 }}>
                  <Button
                    type="submit"
                    loading={submitting}
                    style={{ flex: 1, minHeight: 44 }}
                  >
                    <LogIn size={17} aria-hidden="true" />
                    Đăng nhập
                  </Button>
                </div>
              </form>

              <div
                style={{
                  borderTop: '1px solid var(--ft-border)',
                  paddingTop: 14,
                }}
                className="ft-stack-sm"
              >
                <div className="ft-row" style={{ gap: 8 }}>
                  <Building2
                    size={16}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <span style={{ fontSize: '0.9375rem' }}>
                    Chưa có tổ chức trên FinTrust?{' '}
                    <Link to="/register" style={{ fontWeight: 600 }}>
                      Đăng ký chủ tổ chức
                    </Link>
                  </span>
                </div>
                <div className="ft-row" style={{ gap: 8 }}>
                  <Smartphone
                    size={16}
                    color="var(--ft-text-muted)"
                    aria-hidden="true"
                  />
                  <span
                    style={{
                      fontSize: '0.875rem',
                      color: 'var(--ft-text-secondary)',
                    }}
                  >
                    Khách hàng vay vui lòng dùng ứng dụng FinTrust iOS.{' '}
                    <Link to="/app-guide">Xem hướng dẫn iOS</Link>
                  </span>
                </div>
              </div>
            </section>

            {/* Sample Email Tiles Panel (ONLY fills email, never bundles/prefills passwords) */}
            <section
              className="ft-card ft-card-pad ft-stack-md"
              aria-labelledby="sample-accounts-heading"
            >
              <div className="ft-row" style={{ gap: 8 }}>
                <UserCheck
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2
                  id="sample-accounts-heading"
                  style={{ margin: 0, fontSize: '1.125rem' }}
                >
                  Tài khoản mẫu (chỉ điền Gmail)
                </h2>
              </div>

              <p
                style={{
                  margin: 0,
                  fontSize: '0.875rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Chọn một ô bên dưới để điền sẵn địa chỉ Gmail vào biểu mẫu bên
                trái, sau đó tự nhập mật khẩu FinTrust để đăng nhập.
              </p>

              {authMode === 'fixture' ? (
                <div className="ft-alert ft-alert-info">
                  <span style={{ fontSize: '0.8125rem' }}>
                    Đang chạy trên dữ liệu Fixture hợp đồng trong khi chờ máy
                    chủ Auth/Supabase. Không có mật khẩu nào được nhúng trong
                    mã nguồn Web; với tài khoản mẫu, bạn có thể nhập bất kỳ mật
                    khẩu hợp lệ dài 12–128 ký tự để kiểm thử phân quyền.
                  </span>
                </div>
              ) : (
                !v2AuthClient.hasCustomSampleEmails() && (
                  <div className="ft-alert ft-alert-info">
                    <span style={{ fontSize: '0.8125rem' }}>
                      Đang nối trực tiếp API thật (<code>/api/v2</code>). Nếu bộ
                      tài khoản mẫu đã dùng Gmail khác trên Supabase, nhập trực
                      tiếp Gmail vào ô bên trái hoặc khai báo{' '}
                      <code>VITE_FINTRUST_V2_SAMPLE_EMAILS</code> trong{' '}
                      <code>.env.local</code> (chỉ điền email, không lưu mật
                      khẩu).
                    </span>
                  </div>
                )
              )}

              <div className="ft-stack-sm">
                {sampleAccounts.map((acc) => {
                  const isSelected = normalizedEmail === acc.email;
                  return (
                    <button
                      key={acc.fixtureKey}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleSelectSampleEmail(acc.email)}
                      className="ft-card ft-card-pad"
                      style={{
                        width: '100%',
                        minHeight: 44,
                        padding: '12px 14px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        backgroundColor: isSelected
                          ? 'var(--ft-mint-soft)'
                          : 'var(--ft-surface)',
                        borderColor: isSelected
                          ? 'var(--ft-primary)'
                          : 'var(--ft-border)',
                        transition:
                          'border-color 0.15s ease, background-color 0.15s ease',
                      }}
                    >
                      <div className="ft-row-between" style={{ width: '100%' }}>
                        <strong style={{ fontSize: '0.9375rem' }}>
                          {acc.displayName}
                        </strong>
                        <div className="ft-row" style={{ gap: 6 }}>
                          <RoleBadge role={acc.role} />
                          {acc.organizationStatus && (
                            <OrgStatusBadge status={acc.organizationStatus} />
                          )}
                        </div>
                      </div>
                      <div
                        className="ft-row-between"
                        style={{
                          width: '100%',
                          fontSize: '0.8125rem',
                          color: 'var(--ft-text-secondary)',
                        }}
                      >
                        <code>{acc.email}</code>
                        <span>{acc.organizationName}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className="ft-row"
                style={{
                  gap: 8,
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-muted)',
                }}
              >
                <ShieldCheck size={15} aria-hidden="true" />
                <span>
                  Quyền và tổ chức luôn được xác thực theo session từ máy chủ.
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}
