import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Building2, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/Button';
import { PasswordInput } from '../../components/PasswordInput';
import { LoadingState } from '../../components/StateBlocks';
import { useSession } from '../../context/SessionContext';
import { PublicLayout } from '../../layouts/PublicLayout';
import { homePathForRole } from '../../services/v2AuthNavigation';
import {
  documentLabels, lenderOnboardingClient as api, onboardingLabels, organizationFields, representativeFields,
  type DocumentKind, type OnboardingDetail,
} from '../../services/lenderOnboardingClient';
import { OnboardingDocuments, OnboardingFieldsSummary } from './OnboardingDocuments';
import './organization-onboarding.css';

const steps = ['Tạo tài khoản tổ chức', 'Xác thực email công ty', 'Thông tin tổ chức',
  'Người đại diện và hồ sơ pháp lý', 'Xem lại và gửi hồ sơ', 'Theo dõi xác minh'];
const kinds = { BANK: 'Ngân hàng thương mại', FINANCE_COMPANY: 'Công ty tài chính',
  OTHER_CREDIT_INSTITUTION: 'Tổ chức tín dụng khác' };

export function RegisterOrganizationPage() {
  const { session, loading, login, signOut, refreshSession } = useSession();
  const navigate = useNavigate();
  const [application, setApplication] = useState<OnboardingDetail | null>(null);
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [terms, setTerms] = useState(false);
  const [accuracy, setAccuracy] = useState(false);
  const [acceptVerification, setAcceptVerification] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<DocumentKind | null>(null);
  const [showSubmission, setShowSubmission] = useState(false);
  const restrictedUser = session?.lenderOnboardingRequired ? session.userId : null;

  function apply(data: OnboardingDetail) {
    setApplication(data);
    setStep(!data.emailVerified ? 2 : ['DRAFT', 'NEEDS_REVISION'].includes(data.status) ? data.step : 6);
  }

  useEffect(() => {
    if (!restrictedUser) return;
    let canceled = false;
    api.current().then(data => {
      if (!canceled) apply(data);
    }).catch(issue => {
      if (!canceled) setError(issue.message);
    });
    return () => { canceled = true; };
  }, [restrictedUser]);

  useEffect(() => {
    if (step !== 6 || application?.status !== 'PENDING_VERIFICATION') return;
    let canceled = false;
    const timer = window.setInterval(() => {
      void api.current().then(data => {
        if (canceled) return;
        if (data.status === 'ACTIVE') void refreshSession();
        apply(data);
      }).catch(() => {});
    }, 8000);
    return () => { canceled = true; window.clearInterval(timer); };
  }, [step, application?.status, refreshSession]);

  async function run(work: () => Promise<void>) {
    setError('');
    setBusy(true);
    try { await work(); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Không thể thực hiện thao tác.'); }
    finally { setBusy(false); }
  }

  async function register(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (password.length < 12 || password.length > 128 || password !== confirmation) {
        throw new Error('Nhập mật khẩu từ 12 đến 128 ký tự và kiểm tra mật khẩu xác nhận.');
      }
      const result = await api.register({ email, password, confirmPassword: confirmation, acceptedTerms: terms });
      const auth = await login({ email, password });
      setPassword('');
      setConfirmation('');
      if (!auth.ok) {
        navigate('/login', { state: { prefillEmail: email, notice: 'Tài khoản đã tạo. Đăng nhập để tiếp tục xác thực.' } });
        return;
      }
      if (!result.otpSent) setError('Chưa gửi được mã. Bạn có thể yêu cầu gửi lại.');
    });
  }

  function update(group: 'profile' | 'representative', key: string, value: string | boolean) {
    setApplication(current => current ? { ...current, [group]: { ...current[group], [key]: value } } : current);
  }

  async function save(next: number) {
    if (!application || uploading) return;
    await run(async () => apply(await api.save({
      profile: application.profile, representative: application.representative, step: next,
    })));
  }

  async function upload(kind: DocumentKind, file?: File) {
    if (busy || uploading) return;
    setError('');
    setUploading(kind);
    try {
      if (file && file.size > 5 * 1024 * 1024) throw new Error('Tệp vượt quá 5 MB.');
      const documents = await api.saveDocument(kind, file);
      setApplication(current => current ? { ...current, documents } : current);
    } catch (issue) { setError((issue as Error).message); }
    finally { setUploading(null); }
  }

  if (session && !restrictedUser) return <Navigate to={homePathForRole(session.role)} replace />;
  if (!loading && !session && step !== 1) return <Navigate to="/login" replace />;
  const currentStep = restrictedUser && !application ? 2 : step;
  return (
    <PublicLayout>
      <div className="ft-container ft-onboarding">
        <section className="ft-ed-surface-card ft-onboarding-card ft-stack-md" aria-labelledby="onboarding-heading">
          <div className="ft-row-between ft-onboarding-heading">
            <h1 id="onboarding-heading" className="ft-ed-h3"><Building2 size={24} aria-hidden="true" /> Đăng ký đối tác cho vay</h1>
            {restrictedUser
              ? <Button size="sm" variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void run(async () => {
                const result = await signOut();
                if (!result.ok) throw new Error(result.error.message);
                navigate('/login');
              })}>Đăng xuất</Button>
              : <Link to="/login">Đăng nhập</Link>}
          </div>
          <div className="ft-stack-xs">
            <span>Bước {currentStep}/6</span>
            <progress max={6} value={currentStep} aria-label="Tiến độ đăng ký" />
          </div>
          <h2 className="ft-ed-h3">{steps[currentStep - 1]}</h2>
          {error && <p className="ft-alert ft-alert-danger" role="alert">{error}</p>}
          {loading || (restrictedUser && !application) ? (
            error ? <Button onClick={() => void run(async () => apply(await api.current()))}>Tải lại hồ sơ</Button>
              : <LoadingState label="Đang tải hồ sơ đăng ký…" />
          ) : step === 1 ? (
            <form className="ft-stack-md" onSubmit={register}>
              <label className="ft-stack-xs">Email công ty<input className="ft-input" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
              <div className="ft-stack-xs">
                <label htmlFor="lender-password">Mật khẩu</label>
                <PasswordInput id="lender-password" autoComplete="new-password" value={password}
                  onChange={e => setPassword(e.target.value)} showLabel="Hiện mật khẩu FinTrust" hideLabel="Ẩn mật khẩu FinTrust" />
              </div>
              <small>Tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.</small>
              <div className="ft-stack-xs">
                <label htmlFor="lender-password-confirmation">Xác nhận mật khẩu</label>
                <PasswordInput id="lender-password-confirmation" autoComplete="new-password" value={confirmation}
                  onChange={e => setConfirmation(e.target.value)} showLabel="Hiện mật khẩu xác nhận" hideLabel="Ẩn mật khẩu xác nhận" />
              </div>
              <label><input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} required /> Tôi đồng ý với điều khoản sử dụng và chính sách bảo mật.</label>
              <div><Button type="submit" loading={busy}>Tiếp tục</Button></div>
            </form>
          ) : application && step === 2 ? (
            <OtpStep key={application.email} application={application} busy={busy}
              onVerify={code => run(async () => { await api.verify(code); apply(await api.current()); })}
              onSend={() => run(async () => {
                const otp = await api.sendOtp();
                setApplication(current => current ? { ...current, otp } : current);
              })}
              onChangeEmail={() => run(async () => {
                const result = await signOut();
                if (!result.ok) throw new Error(result.error.message);
                setApplication(null);
                setEmail('');
                setTerms(false);
                setStep(1);
              })} />
          ) : application && (step === 3 || step === 4) ? (
            <div className="ft-stack-md">
              {application.status === 'NEEDS_REVISION' && <p className="ft-alert ft-alert-warning">Yêu cầu bổ sung của FinTrust. {application.decisionNote}</p>}
              <div className="ft-onboarding-grid">
                {step === 3 ? Object.entries(organizationFields).map(([key, label]) => (
                  <label key={key} className={`ft-stack-xs ${key === 'address' ? 'ft-onboarding-full' : ''}`}>{label}
                    {key === 'kind' ? <select className="ft-input" value={application.profile.kind ?? ''} onChange={e => update('profile', key, e.target.value)}>
                      <option value="">Chọn loại tổ chức</option>
                      {Object.entries(kinds).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select> : <input className="ft-input" value={application.profile[key] ?? ''} onChange={e => update('profile', key, e.target.value)} />}
                  </label>
                )) : Object.entries(representativeFields).map(([key, label]) => (
                  <label key={key} className="ft-stack-xs">{label}<input className="ft-input" value={String(application.representative[key] ?? '')} onChange={e => update('representative', key, e.target.value)} /></label>
                ))}
              </div>
              {step === 4 && <>
                <label><input type="checkbox" checked={application.representative.requiresAuthorization === true}
                  onChange={e => update('representative', 'requiresAuthorization', e.target.checked)} /> Cần giấy ủy quyền</label>
                <h3>Tài liệu pháp lý</h3>
                <div className="ft-onboarding-grid">
                  {(Object.keys(documentLabels) as DocumentKind[]).map(kind => (
                    <label key={kind} className="ft-stack-xs ft-onboarding-upload">
                      {documentLabels[kind]}{kind !== 'AUTHORIZATION' || application.representative.requiresAuthorization ? ' *' : ''}
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy || Boolean(uploading)}
                        onChange={e => { const file = e.target.files?.[0]; if (file) void upload(kind, file); e.target.value = ''; }} />
                      {uploading === kind && <progress aria-label="Đang tải tài liệu lên" />}
                    </label>
                  ))}
                </div>
                <OnboardingDocuments application={application} onRemove={kind => void upload(kind)} disabled={busy || Boolean(uploading)} />
              </>}
              <div className="ft-onboarding-actions">
                {step === 4 && <Button variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void save(3)}>Quay lại</Button>}
                <Button variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void save(step)}>Lưu bản nháp</Button>
                <Button loading={busy} disabled={Boolean(uploading)} onClick={() => void save(step + 1)}>Tiếp tục</Button>
              </div>
            </div>
          ) : application && step === 5 ? (
            <form className="ft-stack-md" onSubmit={e => {
              e.preventDefault();
              void run(async () => apply(await api.submit(application.version, accuracy, acceptVerification)));
            }}>
              <p><strong>{application.email}</strong> · Email đã xác thực</p>
              <OnboardingFieldsSummary application={application} onEdit={setStep} />
              <h3>Tài liệu đã đính kèm</h3>
              <OnboardingDocuments application={application} />
              <label><input type="checkbox" required checked={accuracy} onChange={e => setAccuracy(e.target.checked)} /> Tôi xác nhận thông tin và tài liệu đã cung cấp là chính xác.</label>
              <label><input type="checkbox" required checked={acceptVerification} onChange={e => setAcceptVerification(e.target.checked)} /> Tôi đồng ý với điều khoản và quy trình xác minh của FinTrust.</label>
              <div className="ft-onboarding-actions">
                <Button variant="outline" onClick={() => setStep(4)} disabled={busy}>Quay lại</Button>
                <Button type="submit" loading={busy}>Gửi hồ sơ xác minh</Button>
              </div>
            </form>
          ) : application ? (
            <section className="ft-stack-md">
              <strong role="status">{onboardingLabels[application.status] ?? application.status}</strong>
              <dl className="ft-onboarding-meta">
                <dt>Mã hồ sơ</dt><dd>{application.id}</dd><dt>Tổ chức</dt><dd>{application.name}</dd>
                <dt>Email Owner</dt><dd>{application.email}</dd>
                <dt>Ngày gửi</dt><dd>{application.submittedAt ? new Date(application.submittedAt).toLocaleString('vi-VN') : 'Chưa gửi'}</dd>
              </dl>
              <ol className="ft-onboarding-steps" aria-label="Tiến trình xác minh">
                <li data-completed={Boolean(application.submittedAt) || undefined}>Đã tiếp nhận</li>
                <li aria-current={application.status === 'PENDING_VERIFICATION' ? 'step' : undefined}>
                  {application.status === 'REJECTED' ? 'FinTrust đã từ chối' : 'FinTrust xác minh hồ sơ'}
                </li>
                <li>Kích hoạt tổ chức</li>
              </ol>
              {application.decisionNote && <p>{application.decisionNote}</p>}
              <Button variant="outline" onClick={() => setShowSubmission(value => !value)}>{showSubmission ? 'Ẩn hồ sơ' : 'Xem hồ sơ đã gửi'}</Button>
              {showSubmission && <><OnboardingFieldsSummary application={application} /><OnboardingDocuments application={application} /></>}
            </section>
          ) : null}
        </section>
        <aside className="ft-ed-surface-card ft-onboarding-card ft-stack-md">
          <h2 className="ft-ed-h3"><ShieldCheck size={20} aria-hidden="true" /> Quy trình kích hoạt tổ chức</h2>
          <ol className="ft-onboarding-steps">
            {steps.map((label, index) => <li key={label} aria-current={index + 1 === currentStep ? 'step' : undefined}
              data-completed={index + 1 < currentStep || undefined}>{label}</li>)}
          </ol>
          <p>FinTrust kiểm tra hồ sơ pháp lý trước khi kích hoạt quyền nghiệp vụ cho Owner.</p>
          <details>
            <summary>Hướng dẫn điểm FHS và điểm sàn gói vay</summary>
            <p>FHS dùng thang 0–100. Các mốc tham khảo gồm 85–100 Tốt, 70–84 Khá, 50–69 Trung bình và 0–49 Yếu.
              Owner có thể dùng Gợi ý điểm sàn hoặc tự nhập ngưỡng khi tạo gói vay.</p>
          </details>
        </aside>
      </div>
    </PublicLayout>
  );
}

function OtpStep({ application, busy, onVerify, onSend, onChangeEmail }: {
  application: OnboardingDetail; busy: boolean;
  onVerify: (code: string) => void; onSend: () => void; onChangeEmail: () => void;
}) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [now, setNow] = useState(Date.now);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const countdown = (deadline?: string) => deadline ? Math.max(0, Math.ceil((+new Date(deadline) - now) / 1000)) : 0;
  const resend = countdown(application.otp?.resendAt);
  const expiry = countdown(application.otp?.expiresAt);
  function fill(index: number, text: string) {
    const values = text.replace(/\D/g, '').slice(0, 6).split('');
    if (values.length === 6) index = 0;
    setDigits(current => current.map((char, i) => i === index && !values.length ? '' : values[i - index] ?? char));
    if (values.length) inputs.current[Math.min(index + values.length, 5)]?.focus();
  }
  return (
    <form className="ft-stack-md" onSubmit={e => { e.preventDefault(); onVerify(digits.join('')); }}>
      <p>Mã xác thực gửi đến <strong>{application.email}</strong>.</p>
      <div className="ft-onboarding-otp">
        {digits.map((digit, index) => <input key={index} className="ft-input" inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'} aria-label={`Chữ số ${index + 1}`}
          ref={node => { inputs.current[index] = node; }} value={digit} disabled={busy}
          onChange={e => { if (e.target.value.length === 2 && digit) fill(index, e.target.value.slice(-1)); else fill(index, e.target.value); }}
          onFocus={e => e.target.select()} onPaste={e => { e.preventDefault(); fill(index, e.clipboardData.getData('text')); }}
          onKeyDown={e => { if (e.key === 'Backspace' && !digit && index > 0) inputs.current[index - 1]?.focus(); }} />)}
      </div>
      <small>{expiry ? `Mã còn hiệu lực ${Math.floor(expiry / 60)}:${String(expiry % 60).padStart(2, '0')}` : 'Bạn có thể yêu cầu mã mới.'}</small>
      <div className="ft-onboarding-actions">
        <Button variant="outline" disabled={busy} onClick={onChangeEmail}>Dùng email khác</Button>
        <Button variant="outline" disabled={busy || resend > 0} onClick={() => { setDigits(Array(6).fill('')); onSend(); }}>{resend > 0 ? `Gửi lại sau ${resend}s` : application.otp ? 'Gửi lại OTP' : 'Gửi OTP'}</Button>
        <Button type="submit" loading={busy} disabled={digits.some(digit => !digit) || !expiry}>Xác thực và tiếp tục</Button>
      </div>
    </form>
  );
}
