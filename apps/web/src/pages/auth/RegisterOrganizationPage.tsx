import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Gauge,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { PasswordInput } from '../../components/PasswordInput';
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
import {
  formatCleanErrorMessage,
  formatCleanOrgName,
} from '../../utils/displayText';

export function RegisterOrganizationPage() {
  const { session, loading, registerLenderOwner } = useSession();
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
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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
      setSubmitError(formatCleanErrorMessage(outcome.result.error.message));
      return;
    }

    if (outcome.stage === 'loginAfterRegister' && !outcome.result.ok) {
      pushToast(
        'Đã tạo tài khoản Chủ tổ chức. Vui lòng đăng nhập để vào cổng tổ chức.',
        'info',
      );
      navigate('/login', {
        replace: true,
        state: {
          prefillEmail: normalizeGmail(email),
          notice:
            'Hồ sơ tổ chức đã được tạo. Vui lòng đăng nhập lại bằng Gmail và mật khẩu vừa đăng ký.',
        },
      });
      return;
    }

    if (outcome.stage === 'complete' && outcome.result.ok) {
      const cleanOrg =
        formatCleanOrgName(outcome.registration.organization?.name) ??
        organizationName.trim();
      pushToast(`Đăng ký thành công tổ chức ${cleanOrg}.`, 'success');
      navigate(homePathForRole(outcome.result.data.session.role), {
        replace: true,
      });
    }
  };

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" style={{ paddingBottom: 16 }} aria-labelledby="register-page-title">
          <div className="ft-container">
            <Link to="/login" className="ft-ed-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại đăng nhập
            </Link>

            <div className="ft-ed-hero-animate">
              <h1 id="register-page-title" className="ft-ed-h1">
                Đăng ký Chủ tổ chức cho vay
              </h1>
              <p className="ft-ed-lead">
                Tạo tài khoản người đại diện và khởi tạo hồ sơ tổ chức cho vay
                ở trạng thái bản nháp để gửi FinTrust xác minh trước khi công bố
                gói vay.
              </p>
            </div>
          </div>
        </section>

        <section className="ft-ed-navy-band" aria-label="Biểu mẫu đăng ký tổ chức">
          <div className="ft-container">
            <div className="ft-ed-auth-grid">
              <section
                className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate ft-ed-hero-animate--delay-1"
                aria-labelledby="register-form-heading"
              >
                <div className="ft-row" style={{ gap: 9 }}>
                  <Building2
                    size={20}
                    color="var(--ed-emerald)"
                    aria-hidden="true"
                  />
                  <h2 id="register-form-heading" className="ft-ed-h3">
                    Thông tin người đại diện và tổ chức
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
                    label="Họ và tên người đại diện"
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
                      helpText="Hồ sơ tổ chức mới tạo ở trạng thái bản nháp chờ xác minh."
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
                          placeholder="Ví dụ: Ngân hàng Ánh Dương"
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
                          <option value="BANK">Ngân hàng</option>
                          <option value="FINANCE_COMPANY">
                            Công ty tài chính
                          </option>
                        </select>
                      )}
                    </FormField>
                  </div>

                  <FormField
                    label="Địa chỉ Gmail đăng nhập"
                    required
                    helpText="Sử dụng địa chỉ @gmail.com để đăng nhập và quản trị tổ chức."
                    error={fieldErrors.email}
                  >
                    {(fieldProps) => (
                      <input
                        {...fieldProps}
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        className={`ft-input ${fieldErrors.email ? 'error' : ''}`}
                        placeholder="nguoidaidien@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    )}
                  </FormField>

                  <div className="ft-grid ft-grid-2">
                    <FormField
                      label="Mật khẩu FinTrust"
                      required
                      helpText="Từ 12 đến 128 ký tự."
                      error={fieldErrors.password}
                    >
                      {(fieldProps) => (
                        <PasswordInput
                          {...fieldProps}
                          autoComplete="new-password"
                          hasError={Boolean(fieldErrors.password)}
                          placeholder="Từ 12 đến 128 ký tự"
                          value={password}
                          visible={showPassword}
                          onVisibleChange={setShowPassword}
                          showLabel="Hiện mật khẩu FinTrust"
                          hideLabel="Ẩn mật khẩu FinTrust"
                          onChange={(e) => setPassword(e.target.value)}
                        />
                      )}
                    </FormField>

                    <FormField
                      label="Xác nhận mật khẩu"
                      required
                      error={fieldErrors.confirmPassword}
                    >
                      {(fieldProps) => (
                        <PasswordInput
                          {...fieldProps}
                          autoComplete="new-password"
                          hasError={Boolean(fieldErrors.confirmPassword)}
                          placeholder="Nhập lại mật khẩu FinTrust"
                          value={confirmPassword}
                          visible={showConfirmPassword}
                          onVisibleChange={setShowConfirmPassword}
                          showLabel="Hiện mật khẩu xác nhận"
                          hideLabel="Ẩn mật khẩu xác nhận"
                          onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                      )}
                    </FormField>
                  </div>

                  <div className="ft-row-between" style={{ paddingTop: 6 }}>
                    <Link
                      to="/login"
                      className="ft-ed-btn ft-ed-btn-ghost ft-ed-btn-sm"
                    >
                      Đã có tài khoản? Đăng nhập
                    </Link>
                    <Button
                      type="submit"
                      loading={submitting}
                      style={{ minHeight: 48 }}
                    >
                      <UserPlus size={17} aria-hidden="true" />
                      Tạo tổ chức và đăng nhập
                    </Button>
                  </div>
                </form>
              </section>

              <aside className="ft-ed-surface-card ft-stack-md ft-ed-hero-animate ft-ed-hero-animate--delay-2">
                <div className="ft-row" style={{ gap: 8 }}>
                  <ShieldCheck
                    size={20}
                    color="var(--ed-emerald)"
                    aria-hidden="true"
                  />
                  <h2 className="ft-ed-h3">Quy trình kích hoạt tổ chức</h2>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.9375rem',
                    color: 'var(--ed-muted)',
                    lineHeight: 1.6,
                  }}
                >
                  Tài khoản tạo tại đây mang vai trò{' '}
                  <strong>Chủ tổ chức</strong> với hồ sơ đơn vị ở trạng thái{' '}
                  <strong>Bản nháp</strong>. Sau khi hoàn tất thông tin và được
                  FinTrust xác minh, bạn có thể mời Quản lý, Chuyên viên và công
                  bố gói vay lên danh mục công khai.
                </p>
                <div
                  style={{
                    paddingTop: 14,
                    borderTop: '1px solid var(--ed-line)',
                  }}
                  className="ft-stack-sm"
                >
                  <div className="ft-row" style={{ gap: 8 }}>
                    <Gauge
                      size={18}
                      color="var(--ed-emerald)"
                      aria-hidden="true"
                    />
                    <h3
                      className="ft-ed-h3"
                      style={{ fontSize: '1rem', margin: 0 }}
                    >
                      Hướng dẫn điểm FHS và điểm sàn gói vay
                    </h3>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.875rem',
                      color: 'var(--ed-muted)',
                      lineHeight: 1.6,
                    }}
                  >
                    Người vay trên FinTrust liên kết tài khoản ngân hàng và chủ
                    động bấm tính{' '}
                    <strong>Điểm sức khỏe tài chính (FHS, thang 0–100)</strong>{' '}
                    dựa trên dòng tiền còn lại sau chi tiêu thiết yếu và nghĩa
                    vụ trả nợ. Các mốc tham khảo:{' '}
                    <strong>85–100 Tốt</strong>, <strong>70–84 Khá</strong>,{' '}
                    <strong>50–69 Trung bình</strong>,{' '}
                    <strong>0–49 Yếu</strong>.
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.875rem',
                      color: 'var(--ed-muted)',
                      lineHeight: 1.6,
                    }}
                  >
                    Khi soạn phiên bản gói vay, Chủ tổ chức hoặc Quản lý có thể
                    bấm <strong>Gợi ý điểm sàn</strong> để nhận ngưỡng tham
                    khảo kèm lý do, hoặc <strong>nhập tay</strong> và chỉnh sửa
                    theo khẩu vị rủi ro của đơn vị. Mọi ngưỡng điểm sàn đều cần
                    được xác nhận trước khi lưu và công bố. Hồ sơ dưới điểm
                    sàn vẫn được gửi và cần xét duyệt thủ công.
                  </p>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--ed-muted)',
                    lineHeight: 1.6,
                    paddingTop: 12,
                    borderTop: '1px solid var(--ed-line)',
                  }}
                >
                  Nếu bạn được mời tham gia một tổ chức đã có trên FinTrust, hãy
                  sử dụng{' '}
                  <Link
                    to="/invitations/accept"
                    style={{ fontWeight: 600, color: 'var(--ed-emerald)' }}
                  >
                    trang Nhận lời mời
                  </Link>
                  .
                </p>
              </aside>
            </div>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
