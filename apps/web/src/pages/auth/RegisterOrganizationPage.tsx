import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Building2,
  Eye,
  EyeOff,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { LoadingState } from '../../components/StateBlocks';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { PublicLayout } from '../../layouts/PublicLayout';
import { homePathForRole } from '../../services/v2AuthNavigation';
import {
  normalizeGmail,
  validateV2LenderRegistrationForm,
} from '../../services/v2AuthValidation';
import type { V2OrganizationKind } from '../../types/v2Auth';

export function RegisterOrganizationPage() {
  const { session, loading, authMode, registerLenderOwner } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationKind, setOrganizationKind] =
    useState<V2OrganizationKind>('BANK');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return (
      <PublicLayout>
        <div className="ft-container" style={{ paddingTop: 48 }}>
          <LoadingState label="Đang kiểm tra phiên làm việc..." />
        </div>
      </PublicLayout>
    );
  }

  if (session) {
    return <Navigate to={homePathForRole(session.role)} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validationErrors = validateV2LenderRegistrationForm({
      displayName,
      organizationName,
      organizationKind,
      email,
      password,
      confirmPassword,
    });
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    const outcome = await registerLenderOwner({
      kind: 'LENDER',
      credentials: {
        email: normalizeGmail(email),
        password,
      },
      displayName: displayName.trim(),
      organizationName: organizationName.trim(),
      organizationKind,
    });

    setSubmitting(false);

    if (outcome.stage === 'register' && !outcome.result.ok) {
      if (outcome.result.error.fieldErrors) {
        setFieldErrors(outcome.result.error.fieldErrors);
      }
      setSubmitError(outcome.result.error.message);
      return;
    }

    if (outcome.stage === 'loginAfterRegister' && !outcome.result.ok) {
      pushToast(
        'Đã tạo tài khoản Chủ tổ chức. Vui lòng đăng nhập lại để vào cổng tổ chức.',
        'info',
      );
      navigate('/login', {
        replace: true,
        state: {
          prefillEmail: normalizeGmail(email),
          notice: `Hồ sơ chủ tổ chức và tổ chức bản nháp đã được tạo, nhưng bước đăng nhập tự động gặp sự cố: ${outcome.result.error.message}`,
        },
      });
      return;
    }

    if (outcome.stage === 'complete' && outcome.result.ok) {
      pushToast(
        `Đăng ký thành công tổ chức ${outcome.registration.organization?.name ?? ''} (Bản nháp).`,
        'success',
      );
      navigate(homePathForRole(outcome.result.data.session.role), {
        replace: true,
      });
    }
  };

  return (
    <PublicLayout>
      <div className="ft-container" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <div
          className="ft-stack-lg"
          style={{ maxWidth: 680, marginInline: 'auto' }}
        >
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)' }}>
                Đăng ký Chủ tổ chức cho vay
              </h1>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Khởi tạo tài khoản Chủ tổ chức (<code>LENDER_OWNER</code>) và hồ
                sơ tổ chức mới ở trạng thái Bản nháp (<code>DRAFT</code>) chờ
                FinTrust xác minh.
              </p>
            </div>
            <Link to="/login" className="ft-btn ft-btn-outline ft-btn-sm">
              Đã có tài khoản? Đăng nhập
            </Link>
          </div>

          <div className="ft-alert ft-alert-info">
            <ShieldCheck size={18} aria-hidden="true" />
            <span style={{ fontSize: '0.875rem' }}>
              Tài khoản tạo tại đây mặc định mang vai trò{' '}
              <strong>Chủ tổ chức</strong> với tổ chức mới ở trạng thái{' '}
              <strong>Bản nháp</strong>. Quản trị nền tảng được cấp riêng; Quản
              lý và Nhân viên tham gia theo lời mời của tổ chức đã hoạt động.
            </span>
          </div>

          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row-between">
              <div className="ft-row" style={{ gap: 8 }}>
                <Building2
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
                  Thông tin chủ tổ chức &amp; đơn vị
                </h2>
              </div>
              <span
                className={`ft-badge ${
                  authMode === 'api' ? 'ft-badge-info' : 'ft-badge-demo'
                }`}
              >
                {authMode === 'api'
                  ? 'API Auth PostgreSQL'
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
                label="Họ và tên người đại diện (hiển thị)"
                required
                helpText="Từ 2 đến 100 ký tự."
                error={fieldErrors.displayName}
              >
                {(fieldProps) => (
                  <input
                    {...fieldProps}
                    type="text"
                    autoComplete="name"
                    className={`ft-input ${
                      fieldErrors.displayName ? 'error' : ''
                    }`}
                    placeholder="Ví dụ: Nguyễn Minh Tâm"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                )}
              </FormField>

              <div className="ft-grid ft-grid-2">
                <FormField
                  label="Tên tổ chức cho vay"
                  required
                  helpText="Tổ chức mới tạo sẽ ở trạng thái Bản nháp (DRAFT)."
                  error={fieldErrors.organizationName}
                >
                  {(fieldProps) => (
                    <input
                      {...fieldProps}
                      type="text"
                      autoComplete="organization"
                      className={`ft-input ${
                        fieldErrors.organizationName ? 'error' : ''
                      }`}
                      placeholder="Ví dụ: Ngân hàng Ánh Dương Demo"
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Loại hình tổ chức"
                  required
                  error={fieldErrors.organizationKind}
                >
                  {(fieldProps) => (
                    <select
                      {...fieldProps}
                      className={`ft-select ${
                        fieldErrors.organizationKind ? 'error' : ''
                      }`}
                      value={organizationKind}
                      onChange={(e) =>
                        setOrganizationKind(
                          e.target.value as V2OrganizationKind,
                        )
                      }
                    >
                      <option value="BANK">Ngân hàng (BANK)</option>
                      <option value="FINANCE_COMPANY">
                        Công ty tài chính (FINANCE_COMPANY)
                      </option>
                    </select>
                  )}
                </FormField>
              </div>

              <FormField
                label="Địa chỉ Gmail đăng nhập"
                required
                helpText="Chỉ chấp nhận địa chỉ @gmail.com dùng cho môi trường thử nghiệm."
                error={fieldErrors.email}
              >
                {(fieldProps) => (
                  <input
                    {...fieldProps}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    className={`ft-input ${fieldErrors.email ? 'error' : ''}`}
                    placeholder="owner.demo@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                )}
              </FormField>

              <div className="ft-grid ft-grid-2">
                <FormField
                  label="Mật khẩu FinTrust"
                  required
                  helpText="Tối thiểu 12 ký tự, tối đa 128 ký tự."
                  error={fieldErrors.password}
                >
                  {(fieldProps) => (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        {...fieldProps}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        className={`ft-input ${
                          fieldErrors.password ? 'error' : ''
                        }`}
                        style={{ flex: 1 }}
                        placeholder="Từ 12 đến 128 ký tự"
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

                <FormField
                  label="Xác nhận mật khẩu"
                  required
                  error={fieldErrors.confirmPassword}
                >
                  {(fieldProps) => (
                    <input
                      {...fieldProps}
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className={`ft-input ${
                        fieldErrors.confirmPassword ? 'error' : ''
                      }`}
                      placeholder="Nhập lại mật khẩu FinTrust"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  )}
                </FormField>
              </div>

              <div className="ft-row-between" style={{ paddingTop: 4 }}>
                <Link to="/login" className="ft-btn ft-btn-ghost">
                  Quay lại đăng nhập
                </Link>
                <Button
                  type="submit"
                  loading={submitting}
                  style={{ minHeight: 44 }}
                >
                  <UserPlus size={17} aria-hidden="true" />
                  Tạo tổ chức &amp; Đăng nhập
                </Button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
