import { useEffect, useState } from 'react';
import { Button } from '../../components/Button';
import {
  documentLabels, lenderOnboardingClient, organizationFields, representativeFields,
  type DocumentKind, type OnboardingDetail, type OnboardingDocument,
} from '../../services/lenderOnboardingClient';

export function OnboardingFieldsSummary({ application, onEdit }: {
  application: Pick<OnboardingDetail, 'profile' | 'representative'>;
  onEdit?: (step: number) => void;
}) {
  return (
    <div className="ft-onboarding-grid">
      {[
        { title: 'Thông tin tổ chức', data: application.profile, fields: organizationFields, step: 3 },
        { title: 'Người đại diện', data: application.representative, fields: representativeFields, step: 4 },
      ].map(({ title, data, fields, step }) => (
        <section key={title} className="ft-stack-sm">
          <div className="ft-row-between"><h3>{title}</h3>
            {onEdit && <Button size="sm" variant="outline" onClick={() => onEdit(step)}>Chỉnh sửa</Button>}
          </div>
          <dl className="ft-onboarding-meta">
            {Object.entries(fields).map(([key, label]) => <div key={key}>
              <dt>{label}</dt><dd>{displayValue(key, data[key])}</dd>
            </div>)}
          </dl>
        </section>
      ))}
    </div>
  );
}

function displayValue(key: string, value: string | boolean | undefined) {
  if (key === 'kind') {
    const kinds: Record<string, string> = { BANK: 'Ngân hàng thương mại', FINANCE_COMPANY: 'Công ty tài chính',
      OTHER_CREDIT_INSTITUTION: 'Tổ chức tín dụng khác' };
    return kinds[String(value)] ?? '—';
  }
  return value || '—';
}

export function OnboardingDocuments({ application, asAdmin, onRemove, disabled }: {
  application: Pick<OnboardingDetail, 'id' | 'documents'>;
  asAdmin?: boolean;
  onRemove?: (kind: DocumentKind) => void;
  disabled?: boolean;
}) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<{ url: string; doc: OnboardingDocument } | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => { setPreview(null); }, [application.id, application.documents]);

  async function open(doc: OnboardingDocument, download: boolean) {
    setPending(true);
    setError('');
    try {
      const blob = await lenderOnboardingClient.document(application.id, doc.id, asAdmin);
      const url = URL.createObjectURL(blob);
      if (download) {
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else setPreview({ url, doc });
    } catch (issue) { setError((issue as Error).message); }
    finally { setPending(false); }
  }

  return (
    <div className="ft-stack-sm">
      {!application.documents.length && <p>Chưa có tài liệu.</p>}
      {application.documents.map(doc => (
        <div className="ft-onboarding-doc" key={doc.id}>
          <div><strong>{documentLabels[doc.kind]}</strong><br /><small>{doc.name} · {Math.ceil(doc.size / 1024)} KB</small></div>
          <div className="ft-onboarding-actions">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => void open(doc, false)}>Xem</Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => void open(doc, true)}>Tải xuống</Button>
            {onRemove && <Button size="sm" variant="outline" disabled={disabled} onClick={() => onRemove(doc.kind)}>Gỡ</Button>}
          </div>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      {preview && <section className="ft-stack-sm">
        <div className="ft-row-between"><strong>{preview.doc.name}</strong>
          <Button size="sm" variant="outline" onClick={() => setPreview(null)}>Đóng bản xem</Button>
        </div>
        {preview.doc.mime.startsWith('image/') ? <img className="ft-onboarding-preview" src={preview.url} alt={preview.doc.name} />
          : <iframe className="ft-onboarding-preview" src={preview.url} title={preview.doc.name} sandbox="" />}
      </section>}
    </div>
  );
}
