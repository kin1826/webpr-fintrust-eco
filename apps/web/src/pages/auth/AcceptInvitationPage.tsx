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
      errors.invitationToken = 'Vui lòng nhập mã lời mời (invitation token).';
    }
    if (cleanName.length < 2) {
      errors.displayName = 'Vui lòng nhập họ và tên tối thiểu 2 ký tự.';
    }
    if (!V2_GMAIL_REGEX.test(cleanEmail)) {
      errors.email = 'Vui lòng nhập đúng email Gmail đã được mời (@gmail.com).';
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
      setSubmitError(acceptResult.error.message);
      return;
    }

    idemRef.current = null;

    // Auto-login to enter the role-scoped lender workspace immediately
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
          'Lời mời đã được kích hoạt thành công. Hãy đăng nhập bằng email và mật khẩu vừa thiết lập.',
      },
    });
  };

  return (
    <PublicLayout>
      <div
        className="ft-container"
        style={{ paddingBlock: 'clamp(24px, 4vw, 48px)', maxWidth: 560 }}
      >
        <div className="ft-stack-lg">
          <Link
            to="/login"
            className="ft-row"
            style={{
              gap: 6,
              fontSize: '0.875rem',
              color: 'var(--ft-text-secondary)',
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Quay lại đăng nhập
          </Link>

          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-stack-sm" style={{ gap: 6 }}>
              <div className="ft-row" style={{ gap: 8 }}>
                <KeyRound
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                  Nhận lời mời tham gia tổ chức
                </h1>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.9375rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Nhập mã lời mời do Chủ tổ chức cấp cùng địa chỉ Gmail được mời để
                kích hoạt tài khoản Quản lý hoặc Nhân viên trên FinTrust.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="ft-stack-md" noValidate>
              <FormField
                label="Mã lời mời (Invitation Token)"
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
                label="Họ và tên hiển thị"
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
                label="Email Gmail được mời"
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
                    placeholder="nhanvien@gmail.com"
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
                style={{ width: '100%' }}
              >
                <UserCheck size={16} aria-hidden="true" />
                {submitting
                  ? 'Đang kích hoạt tài khoản...'
                  : 'Chấp nhận lời mời & Kích hoạt'}
              </Button>
            </form>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
