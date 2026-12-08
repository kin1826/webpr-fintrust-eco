import type { ReactNode } from 'react';
import { AlertCircle, Inbox, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button } from './Button';
import { formatCleanErrorMessage } from '../utils/displayText';

export function LoadingState({
  label = 'Đang tải dữ liệu...',
}: {
  label?: string;
}) {
  return (
    <div
      className="ft-card ft-card-pad"
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        paddingBlock: 48,
        textAlign: 'center',
      }}
    >
      <div className="ft-spinner" aria-hidden="true" />
      <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="ft-card ft-card-pad"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        paddingBlock: 48,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          backgroundColor: 'var(--ft-mint-soft)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--ft-primary)',
        }}
      >
        <Inbox size={24} aria-hidden="true" />
      </div>
      <h3 style={{ margin: 0, fontSize: '1.125rem' }}>{title}</h3>
      <p
        style={{
          margin: 0,
          color: 'var(--ft-text-secondary)',
          maxWidth: 480,
        }}
      >
        {description}
      </p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Chưa thể tải dữ liệu',
  description,
  onRetry,
}: {
  title?: string;
  description: string;
  onRetry?: () => void;
}) {
  const cleanDescription = formatCleanErrorMessage(description);
  return (
    <div
      className="ft-card ft-card-pad"
      role="alert"
      style={{
        borderColor: 'var(--ft-danger-border)',
        backgroundColor: '#ffffff',
        borderTop: '3px solid var(--ft-danger-text)',
      }}
    >
      <div className="ft-stack-sm">
        <div className="ft-row">
          <AlertCircle
            size={20}
            color="var(--ft-danger-text)"
            aria-hidden="true"
          />
          <h3
            style={{
              margin: 0,
              fontSize: '1.0625rem',
              color: 'var(--ft-text)',
            }}
          >
            {title}
          </h3>
        </div>
        <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          {cleanDescription}
        </p>
        {onRetry && (
          <div style={{ marginTop: 4 }}>
            <Button variant="primary" size="sm" onClick={onRetry}>
              <RotateCcw size={14} aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function ForbiddenState({
  title = 'Không đủ quyền truy cập',
  description,
  action,
}: {
  title?: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="ft-card ft-card-pad"
      role="alert"
      style={{
        borderColor: 'var(--ft-warning-border)',
        backgroundColor: '#ffffff',
        borderTop: '3px solid var(--ft-warning-text)',
      }}
    >
      <div className="ft-stack-sm">
        <div className="ft-row">
          <ShieldAlert
            size={20}
            color="var(--ft-warning-text)"
            aria-hidden="true"
          />
          <h3
            style={{
              margin: 0,
              fontSize: '1.0625rem',
              color: 'var(--ft-text)',
            }}
          >
            {title}
          </h3>
        </div>
        <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          {description}
        </p>
        {action && <div style={{ marginTop: 4 }}>{action}</div>}
      </div>
    </div>
  );
}
