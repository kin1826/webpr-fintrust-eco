import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ChevronDown,
  LogIn,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { PasswordInput } from '../../components/PasswordInput';
import { LoadingState } from '../../components/StateBlocks';
import { OrgStatusBadge, RoleBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import {
  MISSING_LOCAL_PASSWORD_GUIDANCE,
  applySampleAccountSelection,
  loadDevDemoAutofill,
  type V2DevDemoCredential,
} from '../../services/v2DevDemoAutofill';
import { resolvePostLoginPath } from '../../services/v2AuthNavigation';
import {
  normalizeGmail,
  validateV2Credentials,
} from '../../services/v2AuthValidation';
import type { V2SampleAccount } from '../../types/v2Auth';
import { PublicLayout } from '../../layouts/PublicLayout';
import {
  formatCleanErrorMessage,
  formatCleanOrgName,
  formatCleanPersonName,
} from '../../utils/displayText';

interface LoginRedirectState {
  from?: string;
  notice?: string;
  prefillEmail?: string;
}

export function LoginPage() {
  const {
    session,
    loading,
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
  const [passwordGuidance, setPasswordGuidance] = useState<string | null>(null);
  const [devAccounts, setDevAccounts] = useState<
    Record<string, V2DevDemoCredential>
  >({});
  const [devAutofillLoaded, setDevAutofillLoaded] = useState(false);

  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const submitButtonRef = useRef<HTMLButtonElement | null>(null);
  const selectionSeqRef = useRef(0);

  useEffect(() => {
    if (redirectState?.prefillEmail) {
      setEmail(redirectState.prefillEmail);
    }
  }, [redirectState?.prefillEmail]);

  useEffect(() => {
    let active = true;
    void loadDevDemoAutofill().then((payload) => {
      if (!active) return;
      setDevAccounts(payload.accounts);
      setDevAutofillLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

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
        to={session.lenderOnboardingRequired ? '/register' : resolvePostLoginPath(session.role, redirectState?.from)}
        replace
      />
    );
  }

  const normalizedEmail = normalizeGmail(email);
  const bannerNotice = redirectState?.notice || sessionNotice;

  const handleSelectSampleAccount = async (acc: V2SampleAccount) => {
    const seq = ++selectionSeqRef.current;
    clearSessionNotice();
    let effectiveDevAccounts = devAccounts;
    if (!devAutofillLoaded) {
      const payload = await loadDevDemoAutofill();
      if (seq !== selectionSeqRef.current) return;
      effectiveDevAccounts = payload.accounts;
      setDevAccounts(payload.accounts);
      setDevAutofillLoaded(true);
    }
    const selection = applySampleAccountSelection(acc, effectiveDevAccounts);
    setEmail(selection.email);
    setPassword(selection.password);
    setShowPassword(false);
    setPasswordGuidance(
      selection.hasPassword ? null : MISSING_LOCAL_PASSWORD_GUIDANCE,
    );
    setFieldErrors((prev) => {
      if (!prev.email && !prev.password) return prev;
      const next = { ...prev };
      delete next.email;
      delete next.password;
      return next;
    });
    setSubmitError(null);
    window.requestAnimationFrame(() => {
      if (selection.hasPassword) {
        submitButtonRef.current?.focus();
      } else {
        passwordInputRef.current?.focus();
      }
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearSessionNotice();
    setSubmitError(null);

    const validationErrors = validateV2Credentials(email, password, false);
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
      setSubmitError(formatCleanErrorMessage(res.error.message));
      return;
    }

    setPassword('');
    const destination = res.data.session.lenderOnboardingRequired ? '/register' : resolvePostLoginPath(
      res.data.session.role,
      redirectState?.from,
    );
    pushToast(
      `Đăng nhập thành công: ${formatCleanPersonName(res.data.session.displayName)}`,
      'success',
    );
    navigate(destination, { replace: true });
  };

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" style={{ paddingBottom: 16 }} aria-labelledby="login-page-title">
          <div className="ft-container">
            <div className="ft-ed-hero-animate">
              <h1 id="login-page-title" className="ft-ed-h1">
                Đăng nhập FinTrust
              </h1>
              <p className="ft-ed-lead">
                Dành cho đại diện tổ chức cho vay và quản trị viên FinTrust.
                Nhập địa chỉ email và mật khẩu để truy cập đúng không gian làm
                việc.
              </p>
            </div>

            {bannerNotice && (
              <div
                className="ft-alert ft-alert-warning"
                role="status"
                style={{ marginTop: 18 }}
              >
                <span>{bannerNotice}</span>
              </div>
            )}

            {sessionError && (
              <div
                className="ft-alert ft-alert-danger"
                role="alert"
                style={{ marginTop: 18 }}
              >
                <span>{formatCleanErrorMessage(sessionError)}</span>
              </div>
            )}
          </div>
        </section>

        <section className="ft-ed-navy-band" aria-label="Biểu mẫu đăng nhập">
          <div className="ft-container">
            <div className="ft-ed-auth-grid">
              {/* Cột chính: Biểu mẫu đăng nhập đặt đầu tiên trên cả desktop và mobile */}
              <section
                className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate ft-ed-hero-animate--delay-1"
                aria-labelledby="login-form-heading"
              >
                <div className="ft-row" style={{ gap: 9 }}>
                  <LogIn
                    size={20}
                    color="var(--ed-emerald)"
                    aria-hidden="true"
                  />
                  <h2 id="login-form-heading" className="ft-ed-h3">
                    Thông tin tài khoản
                  </h2>
                </div>

                {submitError && (
                  <div className="ft-alert ft-alert-danger" role="alert">
                    <span>{submitError}</span>
                  </div>
                )}

                <form
                  onSubmit={handleSubmit}
                  className="ft-stack-md"
                  noValidate
                >
                  <FormField
                    label="Địa chỉ email"
                    required
                    helpText="Sử dụng địa chỉ @gmail.com đã đăng ký hoặc được tổ chức cấp quyền."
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
                    helpText="Độ dài từ 12 đến 128 ký tự."
                    error={fieldErrors.password}
                  >
                    {(fieldProps) => (
                      <PasswordInput
                        {...fieldProps}
                        ref={passwordInputRef}
                        autoComplete="current-password"
                        hasError={Boolean(fieldErrors.password)}
                        placeholder="Nhập mật khẩu FinTrust"
                        value={password}
                        visible={showPassword}
                        onVisibleChange={setShowPassword}
                        showLabel="Hiện mật khẩu FinTrust"
                        hideLabel="Ẩn mật khẩu FinTrust"
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setPassword(nextVal);
                          if (nextVal) {
                            setPasswordGuidance(null);
                          }
                        }}
                      />
                    )}
                  </FormField>

                  {passwordGuidance && (
                    <div
                      className="ft-alert ft-alert-warning"
                      role="status"
                      data-testid="login-manual-password-guidance"
                    >
                      <span>{passwordGuidance}</span>
                    </div>
                  )}

                  <Button
                    ref={submitButtonRef}
                    type="submit"
                    loading={submitting}
                    style={{ width: '100%', minHeight: 48 }}
                  >
                    <LogIn size={17} aria-hidden="true" />
                    Đăng nhập
                  </Button>
                </form>

                <div
                  className="ft-stack-sm"
                  style={{
                    borderTop: '1px solid var(--ed-line)',
                    paddingTop: 16,
                  }}
                >
                  <div className="ft-row" style={{ gap: 8 }}>
                    <Building2
                      size={16}
                      color="var(--ed-emerald)"
                      aria-hidden="true"
                    />
                    <span style={{ fontSize: '0.9375rem' }}>
                      Chưa có tổ chức trên FinTrust?{' '}
                      <Link
                        to="/register"
                        style={{ fontWeight: 600, color: 'var(--ed-emerald)' }}
                      >
                        Đăng ký tổ chức cho vay
                      </Link>
                    </span>
                  </div>
                  <div className="ft-row" style={{ gap: 8 }}>
                    <UserCheck
                      size={16}
                      color="var(--ed-emerald)"
                      aria-hidden="true"
                    />
                    <span style={{ fontSize: '0.9375rem' }}>
                      Nhận được mã lời mời từ Chủ tổ chức?{' '}
                      <Link
                        to="/invitations/accept"
                        style={{ fontWeight: 600, color: 'var(--ed-emerald)' }}
                      >
                        Nhận lời mời tham gia tổ chức
                      </Link>
                    </span>
                  </div>
                </div>
              </section>

              {/* Cột phụ: Hướng dẫn vai trò & chọn nhanh tài khoản */}
              <div className="ft-stack-md ft-ed-hero-animate ft-ed-hero-animate--delay-2">
                <section className="ft-ed-surface-card ft-stack-sm">
                  <div className="ft-row" style={{ gap: 8 }}>
                    <Smartphone
                      size={19}
                      color="var(--ed-emerald)"
                      aria-hidden="true"
                    />
                    <h2 className="ft-ed-h3">Bạn là khách hàng cá nhân?</h2>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.9375rem',
                      color: 'var(--ed-muted)',
                      lineHeight: 1.6,
                    }}
                  >
                    Khách hàng cá nhân có thể tìm và so sánh gói vay trực tiếp
                    trên Web, sau đó đăng nhập và nộp hồ sơ trên ứng dụng
                    FinTrust iOS.
                  </p>
                  <div className="ft-row" style={{ gap: 10, marginTop: 4 }}>
                    <Link
                      to="/app-guide"
                      className="ft-ed-text-link"
                      style={{ minHeight: 40 }}
                    >
                      Xem hướng dẫn ứng dụng iOS
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </section>

                <section className="ft-ed-surface-card ft-stack-sm">
                  <div className="ft-row" style={{ gap: 8 }}>
                    <ShieldCheck
                      size={19}
                      color="var(--ed-emerald)"
                      aria-hidden="true"
                    />
                    <h2 className="ft-ed-h3">Phân quyền theo phiên làm việc</h2>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.9rem',
                      color: 'var(--ed-muted)',
                      lineHeight: 1.6,
                    }}
                  >
                    Hệ thống tự động điều hướng đến Cổng Tổ chức hoặc Cổng Quản
                    trị dựa trên vai trò đã được xác thực từ máy chủ.
                  </p>
                </section>

                {sampleAccounts.length > 0 && (
                  <details className="ft-ed-quick-accounts">
                    <summary>
                      <span>Chọn nhanh tài khoản theo vai trò</span>
                      <ChevronDown size={18} aria-hidden="true" />
                    </summary>
                    <div className="ft-stack-sm" style={{ padding: 16 }}>
                      {sampleAccounts.map((acc) => {
                        const effectiveEmail =
                          devAccounts[acc.fixtureKey]?.email ?? acc.email;
                        const isSelected = normalizedEmail === effectiveEmail;
                        const cleanName = formatCleanPersonName(acc.displayName);
                        const cleanOrg = formatCleanOrgName(
                          acc.organizationName,
                        );
                        const showEmailHint = !/demo/i.test(effectiveEmail);

                        return (
                          <button
                            key={acc.fixtureKey}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              void handleSelectSampleAccount(acc);
                            }}
                            className="ft-ed-account-tile"
                          >
                            <div
                              className="ft-row-between"
                              style={{ width: '100%', gap: 8 }}
                            >
                              <strong style={{ fontSize: '0.9375rem' }}>
                                {cleanName}
                              </strong>
                              <div className="ft-row" style={{ gap: 6 }}>
                                <RoleBadge role={acc.role} />
                                {acc.organizationStatus && (
                                  <OrgStatusBadge
                                    status={acc.organizationStatus}
                                  />
                                )}
                              </div>
                            </div>
                            <div
                              className="ft-row-between"
                              style={{
                                width: '100%',
                                fontSize: '0.8125rem',
                                color: 'var(--ed-muted)',
                              }}
                            >
                              <span>
                                {showEmailHint
                                  ? effectiveEmail
                                  : 'Điền sẵn Gmail theo vai trò'}
                              </span>
                              {cleanOrg && <span>{cleanOrg}</span>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
