import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { PublicLayout } from '../layouts/PublicLayout';
import { PortalGuard } from '../components/PortalGuard';

export function P1PlaceholderPage({
  scope,
  title,
  description,
  backTo,
  backLabel,
}: {
  scope: 'public' | 'lender' | 'admin';
  title: string;
  description: string;
  backTo: string;
  backLabel: string;
}) {
  const content = (
    <div className="ft-card ft-card-pad ft-stack-md" style={{ maxWidth: 680 }}>
      <div className="ft-row">
        <Clock size={20} color="var(--ft-primary)" aria-hidden="true" />
        <h1 style={{ margin: 0, fontSize: '1.375rem' }}>{title}</h1>
      </div>
      <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
        {description}
      </p>
      <div className="ft-alert ft-alert-info">
        <span>
          Màn hình này nằm trong phạm vi <strong>Ưu tiên 7 (Web P1)</strong>, sẽ
          được triển khai đầy đủ sau khi nối và nghiệm thu luồng P0 qua API.
        </span>
      </div>
      <div>
        <Link to={backTo} className="ft-btn ft-btn-primary ft-btn-sm">
          {backLabel}
        </Link>
      </div>
    </div>
  );

  if (scope === 'public') {
    return (
      <PublicLayout>
        <div className="ft-container" style={{ paddingTop: 36 }}>
          {content}
        </div>
      </PublicLayout>
    );
  }

  return (
    <PortalGuard
      requiredPortal={scope}
      breadcrumbs={[
        {
          label: scope === 'admin' ? 'Admin' : 'Lender',
          to: scope === 'admin' ? '/admin' : '/lender',
        },
        { label: title },
      ]}
    >
      {content}
    </PortalGuard>
  );
}
