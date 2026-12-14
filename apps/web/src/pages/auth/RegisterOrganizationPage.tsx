import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Building2, Check, CircleCheck, ClipboardCheck,
  FileCheck2, FileText, IdCard, Info, Mail, ShieldCheck, Upload, UserRound,
} from 'lucide-react';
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
const stepIcons = [UserRound, Mail, Building2, IdCard, ClipboardCheck, ShieldCheck];
const stepDescriptions = [
  'Tạo tài khoản Owner đầu tiên cho tổ chức của bạn trên FinTrust.',
  'Xác thực quyền truy cập hộp thư bằng mã OTP gồm 6 chữ số.',
  'Cung cấp thông tin để FinTrust xác minh tổ chức cho vay.',
  'Bổ sung thông tin người đại diện và tải lên giấy tờ xác minh.',
  'Kiểm tra thông tin và tài liệu trước khi gửi FinTrust xác minh.',
  'Theo dõi kết quả xác minh và thông báo từ FinTrust.',
];
const optionalFields = new Set(['taxNumber', 'website']);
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
  const StepIcon = stepIcons[currentStep - 1];
  return (
    <PublicLayout>
      <div className="ft-container ft-onboarding">
        <section className="ft-ed-surface-card ft-onboarding-card ft-onboarding-wizard" aria-labelledby="onboarding-heading">
          <header className="ft-row-between ft-onboarding-heading">
            <h1 id="onboarding-heading"><Building2 size={20} aria-hidden="true" /> Đăng ký đối tác cho vay</h1>
            {restrictedUser
              ? <Button size="sm" variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void run(async () => {
                const result = await signOut();
                if (!result.ok) throw new Error(result.error.message);
                navigate('/login');
              })}>Đăng xuất</Button>
              : <Link to="/login">Đăng nhập</Link>}
          </header>
          <div className="ft-onboarding-progress">
            <span>Bước {currentStep}/6</span>
            <progress max={6} value={currentStep} aria-label="Tiến độ đăng ký" />
          </div>
          {step === 3 && application?.emailVerified && (
            <div className="ft-onboarding-note"><CircleCheck size={18} aria-hidden="true" /> Email công ty đã xác thực</div>
          )}
          <div className="ft-onboarding-step-title">
            <span className="ft-onboarding-icon"><StepIcon size={28} aria-hidden="true" /></span>
            <div>
              <h2>{step === 6 && application?.status === 'PENDING_VERIFICATION'
                ? 'Hồ sơ đang chờ FinTrust xác minh' : steps[currentStep - 1]}</h2>
              <p>{stepDescriptions[currentStep - 1]}</p>
            </div>
          </div>
          {error && <p className="ft-alert ft-alert-danger" role="alert">{error}</p>}
          {loading || (restrictedUser && !application) ? (
            error ? <Button onClick={() => void run(async () => apply(await api.current()))}>Tải lại hồ sơ</Button>
              : <LoadingState label="Đang tải hồ sơ đăng ký…" />
          ) : step === 1 ? (
            <form className="ft-onboarding-form ft-stack-md" onSubmit={register}>
              <label className="ft-stack-xs"><span>Email công ty <span className="ft-onboarding-required" aria-hidden="true">*</span></span><input className="ft-input" type="email" placeholder="partnership@ten-to-chuc.vn" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
              <div className="ft-stack-xs">
                <label htmlFor="lender-password">Mật khẩu <span className="ft-onboarding-required" aria-hidden="true">*</span></label>
                <PasswordInput id="lender-password" placeholder="Nhập mật khẩu" aria-describedby="lender-password-help" autoComplete="new-password" value={password}
                  onChange={e => setPassword(e.target.value)} showLabel="Hiện mật khẩu FinTrust" hideLabel="Ẩn mật khẩu FinTrust" />
                <small id="lender-password-help">Tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.</small>
              </div>
              <div className="ft-stack-xs">
                <label htmlFor="lender-password-confirmation">Xác nhận mật khẩu <span className="ft-onboarding-required" aria-hidden="true">*</span></label>
                <PasswordInput id="lender-password-confirmation" placeholder="Nhập lại mật khẩu" autoComplete="new-password" value={confirmation}
                  onChange={e => setConfirmation(e.target.value)} showLabel="Hiện mật khẩu xác nhận" hideLabel="Ẩn mật khẩu xác nhận" />
              </div>
              <label><input type="checkbox" checked={terms} onChange={e => setTerms(e.target.checked)} required /> Tôi đồng ý với điều khoản sử dụng và chính sách bảo mật.</label>
              <Button className="ft-onboarding-wide-button" type="submit" loading={busy}>Tiếp tục <ArrowRight size={17} aria-hidden="true" /></Button>
              <div className="ft-onboarding-note"><Info size={18} aria-hidden="true" /> Tài khoản này sẽ là Owner đầu tiên của tổ chức.</div>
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
              {step === 4 && <h3>Thông tin người đại diện</h3>}
              <div className="ft-onboarding-grid">
                {step === 3 ? Object.entries(organizationFields).map(([key, label]) => (
                  <label key={key} className={`ft-stack-xs ${key === 'address' ? 'ft-onboarding-full' : ''}`}>
                    <span>{label}{!optionalFields.has(key) && <span className="ft-onboarding-required" aria-hidden="true"> *</span>}</span>
                    {key === 'kind' ? <select className="ft-input" value={application.profile.kind ?? ''} onChange={e => update('profile', key, e.target.value)}>
                      <option value="">Chọn loại tổ chức</option>
                      {Object.entries(kinds).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select> : key === 'address'
                      ? <textarea className="ft-input" rows={2} value={application.profile[key] ?? ''} onChange={e => update('profile', key, e.target.value)} />
                      : <input className="ft-input" inputMode={key === 'supportEmail' ? 'email' : key === 'phone' ? 'tel' : undefined}
                        value={application.profile[key] ?? ''} onChange={e => update('profile', key, e.target.value)} />}
                  </label>
                )) : Object.entries(representativeFields).map(([key, label]) => (
                  <label key={key} className={`ft-stack-xs ${key === 'identityNumber' ? 'ft-onboarding-full' : ''}`}>
                    <span>{label} <span className="ft-onboarding-required" aria-hidden="true">*</span></span>
                    <input className="ft-input" inputMode={key === 'phone' ? 'tel' : key === 'email' ? 'email' : undefined}
                      value={String(application.representative[key] ?? '')} onChange={e => update('representative', key, e.target.value)} />
                  </label>
                ))}
              </div>
              {step === 4 && <>
                <label><input type="checkbox" checked={application.representative.requiresAuthorization === true}
                  onChange={e => update('representative', 'requiresAuthorization', e.target.checked)} /> Cần giấy ủy quyền</label>
                <h3>Tài liệu pháp lý</h3>
                <div className="ft-onboarding-grid">
                  {(Object.keys(documentLabels) as DocumentKind[]).map(kind => (
                    <div key={kind} className="ft-onboarding-upload">
                      <div className="ft-onboarding-tile-title">
                        <span className="ft-onboarding-icon"><FileText size={18} aria-hidden="true" /></span>
                        <strong>{documentLabels[kind]}{(kind !== 'AUTHORIZATION' || application.representative.requiresAuthorization)
                          && <span className="ft-onboarding-required" aria-hidden="true"> *</span>}</strong>
                      </div>
                      <label className="ft-onboarding-file-control">
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy || Boolean(uploading)}
                          aria-label={documentLabels[kind]}
                          onChange={e => { const file = e.target.files?.[0]; if (file) void upload(kind, file); e.target.value = ''; }} />
                        <span><Upload size={16} aria-hidden="true" />
                          {application.documents.some(doc => doc.kind === kind) ? 'Thay tệp' : 'Tải tệp lên'}
                        </span>
                      </label>
                      {uploading === kind && <progress aria-label="Đang tải tài liệu lên" />}
                    </div>
                  ))}
                </div>
                {application.documents.length > 0 && <OnboardingDocuments application={application}
                  onRemove={kind => void upload(kind)} disabled={busy || Boolean(uploading)} />}
                <div className="ft-onboarding-note"><Info size={18} aria-hidden="true" /> PDF, PNG hoặc JPG, tối đa 5 MB mỗi tệp.</div>
              </>}
              <div className="ft-onboarding-actions ft-onboarding-footer">
                {step === 4 && <Button variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void save(3)}><ArrowLeft size={16} aria-hidden="true" /> Quay lại</Button>}
                <Button variant="outline" disabled={busy || Boolean(uploading)} onClick={() => void save(step)}>Lưu bản nháp</Button>
                <Button loading={busy} disabled={Boolean(uploading)} onClick={() => void save(step + 1)}>Tiếp tục <ArrowRight size={17} aria-hidden="true" /></Button>
              </div>
            </div>
          ) : application && step === 5 ? (
            <form className="ft-stack-md" onSubmit={e => {
              e.preventDefault();
              void run(async () => apply(await api.submit(application.version, accuracy, acceptVerification)));
            }}>
              <section className="ft-onboarding-summary-block ft-stack-sm">
                <h3><UserRound size={18} aria-hidden="true" /> Tài khoản Owner</h3>
                <div className="ft-row-between ft-onboarding-heading">
                  <strong>{application.email}</strong>
                  <span className="ft-onboarding-status"><Check size={15} aria-hidden="true" /> Email đã xác thực</span>
                </div>
              </section>
              <div className="ft-onboarding-review-fields"><OnboardingFieldsSummary application={application} onEdit={setStep} /></div>
              <section className="ft-onboarding-summary-block ft-stack-sm">
                <h3><FileCheck2 size={18} aria-hidden="true" /> Tài liệu đã đính kèm</h3>
                <OnboardingDocuments application={application} />
              </section>
              <label><input type="checkbox" required checked={accuracy} onChange={e => setAccuracy(e.target.checked)} /> Tôi xác nhận thông tin và tài liệu đã cung cấp là chính xác.</label>
              <label><input type="checkbox" required checked={acceptVerification} onChange={e => setAcceptVerification(e.target.checked)} /> Tôi đồng ý với điều khoản và quy trình xác minh của FinTrust.</label>
              <div className="ft-onboarding-actions ft-onboarding-footer">
                <Button variant="outline" onClick={() => setStep(4)} disabled={busy}><ArrowLeft size={16} aria-hidden="true" /> Quay lại</Button>
                <Button variant="outline" onClick={() => void save(5)} disabled={busy}>Lưu bản nháp</Button>
                <Button type="submit" loading={busy}>Gửi hồ sơ xác minh <ArrowRight size={17} aria-hidden="true" /></Button>
              </div>
            </form>
          ) : application ? (
            <section className="ft-stack-md">
              <div className="ft-onboarding-receipt">
                <span className="ft-onboarding-icon" aria-hidden="true"><ShieldCheck size={38} /></span>
                <dl className="ft-onboarding-meta">
                  <dt>Mã hồ sơ</dt><dd>{application.id}</dd><dt>Tổ chức</dt><dd>{application.name}</dd>
                  <dt>Email Owner</dt><dd>{application.email}</dd>
                  <dt>Ngày gửi</dt><dd>{application.submittedAt ? new Date(application.submittedAt).toLocaleString('vi-VN') : 'Chưa gửi'}</dd>
                  <dt>Trạng thái</dt><dd><strong className="ft-onboarding-status" role="status">{onboardingLabels[application.status] ?? application.status}</strong></dd>
                </dl>
              </div>
              <ol className="ft-onboarding-tracking" aria-label="Tiến trình xác minh">
                <li data-completed={Boolean(application.submittedAt) || undefined}>Đã tiếp nhận</li>
                <li aria-current={application.status === 'PENDING_VERIFICATION' ? 'step' : undefined}>
                  {application.status === 'REJECTED' ? 'FinTrust đã từ chối' : 'Chờ thẩm định'}
                </li>
                <li>Kích hoạt tổ chức</li>
              </ol>
              {application.decisionNote && <div className="ft-alert ft-alert-warning" role="status">{application.decisionNote}</div>}
              <Button variant="outline" onClick={() => setShowSubmission(value => !value)}>{showSubmission ? 'Ẩn hồ sơ' : 'Xem hồ sơ đã gửi'}</Button>
              {showSubmission && <><OnboardingFieldsSummary application={application} /><OnboardingDocuments application={application} /></>}
            </section>
          ) : null}
        </section>
        <aside className="ft-ed-surface-card ft-onboarding-card ft-stack-md">
          <h2 className="ft-ed-h3"><ShieldCheck size={20} aria-hidden="true" /> Quy trình kích hoạt tổ chức</h2>
          <ol className="ft-onboarding-steps">
            {steps.map((label, index) => <li key={label} aria-current={index + 1 === currentStep ? 'step' : undefined}
              data-completed={index + 1 < currentStep || undefined}>
              <span className="ft-onboarding-step-marker" aria-hidden="true">
                {index + 1 < currentStep ? <Check size={15} /> : index + 1}
              </span>
              {label}
            </li>)}
          </ol>
          <p>FinTrust kiểm tra hồ sơ pháp lý trước khi kích hoạt quyền nghiệp vụ cho Owner.</p>
          <details>
            <summary>Hướng dẫn điểm FTS và điểm sàn gói vay</summary>
            <p>FTS dùng thang 0–100. Các mốc tham khảo gồm 85–100 Tốt, 70–84 Khá, 50–69 Trung bình và 0–49 Yếu.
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
      <div className="ft-onboarding-email"><Mail size={21} aria-hidden="true" /><strong>{application.email}</strong></div>
      <div className="ft-onboarding-otp">
        {digits.map((digit, index) => <input key={index} className="ft-input" inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'} aria-label={`Chữ số ${index + 1}`}
          ref={node => { inputs.current[index] = node; }} value={digit} disabled={busy}
          onChange={e => { if (e.target.value.length === 2 && digit) fill(index, e.target.value.slice(-1)); else fill(index, e.target.value); }}
          onFocus={e => e.target.select()} onPaste={e => { e.preventDefault(); fill(index, e.clipboardData.getData('text')); }}
          onKeyDown={e => { if (e.key === 'Backspace' && !digit && index > 0) inputs.current[index - 1]?.focus(); }} />)}
      </div>
      <div className="ft-onboarding-otp-timing">
        <p>{expiry ? <>Mã còn hiệu lực <strong>{Math.floor(expiry / 60)}:{String(expiry % 60).padStart(2, '0')}</strong></>
          : 'Bạn có thể yêu cầu mã mới.'}</p>
        <button className="ft-onboarding-resend" type="button" disabled={busy || resend > 0}
          onClick={() => { setDigits(Array(6).fill('')); onSend(); }}>
          {resend > 0 ? `Gửi lại sau ${resend}s` : application.otp ? 'Gửi lại OTP' : 'Gửi OTP'}
        </button>
      </div>
      <div className="ft-onboarding-actions ft-onboarding-footer">
        <Button variant="outline" disabled={busy} onClick={onChangeEmail}>Dùng email khác</Button>
        <Button type="submit" loading={busy} disabled={digits.some(digit => !digit) || !expiry}>
          Xác thực và tiếp tục <ArrowRight size={17} aria-hidden="true" />
        </Button>
      </div>
      <div className="ft-onboarding-note"><Info size={18} aria-hidden="true" /> Mã OTP chỉ dùng để xác thực quyền truy cập hộp thư.</div>
    </form>
  );
}
