import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, UserCheck } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { PasswordInput } from '../../components/PasswordInput';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { PublicLayout } from '../../layouts/PublicLayout';
import { resolvePostLoginPath } from '../../services/v2AuthNavigation';
import {
  V2_GMAIL_REGEX,
  V2_PASSWORD_MIN_LEN,
  normalizeGmail,
} from '../../services/v2AuthValidation';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import { formatCleanErrorMessage } from '../../utils/displayText';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const { login } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [invitationToken, setInvitationToken] = useState(
    searchParams.get('token') ?? '',
  );
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const idemRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const errors: Record<string, string> = {};

    const cleanToken = invitationToken.trim();
    const cleanName = displayName.trim();
    const cleanEmail = normalizeGmail(email);

    if (!cleanToken) {
      errors.invitationToken = 'Vui lòng nhập mã lời mời do Chủ tổ chức cung cấp.';
    }
    if (cleanName.length < 2) {
      errors.displayName = 'Vui lòng nhập họ và tên tối thiểu 2 ký tự.';
    }
    if (!V2_GMAIL_REGEX.test(cleanEmail)) {
      errors.email = 'Vui lòng nhập đúng địa chỉ Gmail đã được mời (@gmail.com).';
    }
    if (password.length < V2_PASSWORD_MIN_LEN) {
      errors.password = `Mật khẩu cần tối thiểu ${V2_PASSWORD_MIN_LEN} ký tự.`;
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const fingerprint = `${cleanToken}:${cleanEmail}:${cleanName}`;
    if (idemRef.current?.fingerprint !== fingerprint) {
      idemRef.current = {
        fingerprint,
        key:
          globalThis.crypto?.randomUUID?.() ??
          `accept-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      };
    }

    setSubmitting(true);
    const acceptResult = await v2Phase04Client.invitations.accept(
      {
        invitationToken: cleanToken,
        displayName: cleanName,
        credentials: { email: cleanEmail, password },
      },
      idemRef.current.key,
    );

    if (!acceptResult.ok) {
      setSubmitting(false);
      setSubmitError(formatCleanErrorMessage(acceptResult.error.message));
      return;
    }

    idemRef.current = null;

    const loginResult = await login({ email: cleanEmail, password });
    setSubmitting(false);

    if (loginResult.ok) {
      pushToast('Đã kích hoạt lời mời và đăng nhập vào tổ chức.', 'success');
      navigate(resolvePostLoginPath(loginResult.data.session.role), {
        replace: true,
      });
      return;
    }

    pushToast(
      'Đã chấp nhận lời mời. Vui lòng đăng nhập bằng tài khoản vừa tạo.',
      'success',
    );
    navigate('/login', {
      replace: true,
      state: {
        prefillEmail: cleanEmail,
        notice:
          'Lời mời đã được kích hoạt thành công. Hãy đăng nhập bằng Gmail và mật khẩu vừa thiết lập.',
      },
    });
  };

  return (
    <PublicLayout>
      <div className="ft-ed-page">
        <section className="ft-ed-hero" style={{ paddingBottom: 12 }}>
          <div className="ft-container" style={{ maxWidth: 640 }}>
            <Link to="/login" className="ft-ed-back-link" style={{ marginBottom: 0 }}>
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại đăng nhập
            </Link>
          </div>
        </section>

        <section className="ft-ed-navy-band" aria-labelledby="accept-invite-title">
          <div className="ft-container" style={{ maxWidth: 640 }}>
            <section className="ft-ed-surface-card ft-ed-surface-card--accent ft-stack-md ft-ed-hero-animate">
              <div className="ft-stack-sm" style={{ gap: 6 }}>
                <div className="ft-row" style={{ gap: 9 }}>
                  <KeyRound
                    size={20}
                    color="var(--ed-emerald)"
                    aria-hidden="true"
                  />
                  <h1
                    id="accept-invite-title"
                    className="ft-ed-h2"
                    style={{ fontSize: 'clamp(24px, 3vw, 32px)' }}
                  >
                    Nhận lời mời tham gia tổ chức
                  </h1>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.9375rem',
                    color: 'var(--ed-muted)',
                    lineHeight: 1.6,
                  }}
                >
                  Nhập mã lời mời do Chủ tổ chức cấp cùng địa chỉ Gmail được mời
                  để kích hoạt tài khoản Quản lý hoặc Chuyên viên trên FinTrust.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="ft-stack-md" noValidate>
                <FormField
                  label="Mã lời mời"
                  required
                  error={fieldErrors.invitationToken}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="text"
                      className="ft-input"
                      value={invitationToken}
                      onChange={(e) => setInvitationToken(e.target.value)}
                      placeholder="Dán mã lời mời nhận từ Chủ tổ chức"
                      autoComplete="off"
                    />
                  )}
                </FormField>

                <FormField
                  label="Họ và tên"
                  required
                  error={fieldErrors.displayName}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="text"
                      className="ft-input"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ví dụ: Nguyễn Minh Quân"
                      autoComplete="name"
                    />
                  )}
                </FormField>

                <FormField
                  label="Địa chỉ Gmail được mời"
                  required
                  error={fieldErrors.email}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="email"
                      className="ft-input"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="chuyenvien@gmail.com"
                      autoComplete="email"
                    />
                  )}
                </FormField>

                <FormField
                  label="Mật khẩu mới"
                  required
                  error={fieldErrors.password}
                  helpText={`Tối thiểu ${V2_PASSWORD_MIN_LEN} ký tự.`}
                >
                  {(props) => (
                    <PasswordInput
                      {...props}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      visible={showPassword}
                      onVisibleChange={setShowPassword}
                      showLabel="Hiện mật khẩu mới"
                      hideLabel="Ẩn mật khẩu mới"
                      placeholder={`Nhập mật khẩu tối thiểu ${V2_PASSWORD_MIN_LEN} ký tự`}
                      autoComplete="new-password"
                      hasError={Boolean(fieldErrors.password)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Xác nhận mật khẩu mới"
                  required
                  error={fieldErrors.confirmPassword}
                >
                  {(props) => (
                    <PasswordInput
                      {...props}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      visible={showConfirmPassword}
                      onVisibleChange={setShowConfirmPassword}
                      showLabel="Hiện mật khẩu xác nhận"
                      hideLabel="Ẩn mật khẩu xác nhận"
                      placeholder="Nhập lại mật khẩu mới"
                      autoComplete="new-password"
                      hasError={Boolean(fieldErrors.confirmPassword)}
                    />
                  )}
                </FormField>

                {submitError && (
                  <div className="ft-alert ft-alert-danger" role="alert">
                    {submitError}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={submitting}
                  style={{ width: '100%', minHeight: 48 }}
                >
                  <UserCheck size={17} aria-hidden="true" />
                  {submitting
                    ? 'Đang kích hoạt tài khoản...'
                    : 'Kích hoạt tài khoản'}
                </Button>
              </form>
            </section>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
}
