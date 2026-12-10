import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Badge } from './StatusBadge';
import type { V2Application, V2InboxItem } from '../types/v2Phase06';
import { formatDateTime, formatVnd } from '../utils/format';
import {
  APP_STATUS_META,
  DECISION_SOURCE_LABELS,
  getInboxEventMeta,
} from '../utils/lendingDemoMeta';

interface AutoDisbursementProgressProps {
  app: V2Application;
  receipt?: {
    reference: string;
    amountVnd: number;
    accountMask: string;
    confirmedAt?: string;
  } | null;
  inboxEvents?: V2InboxItem[];
}

export function AutoDisbursementProgress({
  app,
  receipt,
  inboxEvents = [],
}: AutoDisbursementProgressProps) {
  const isContractAutoApproved =
    app.adjudication?.outcome === 'CONTRACT_PASS' ||
    app.decisions?.fintrust?.source === 'CONTRACT_AUTOMATION';
  const isAutoMode = app.disbursementMode === 'AUTO';

  const statusOrder = [
    'ANALYZING',
    'CONTRACT_APPROVED',
    'AWAITING_TERMS_ACCEPTANCE',
    'PAYOUT_IN_PROGRESS',
    'FINAL',
  ] as const;

  let currentStepIndex = 0;
  if (
    app.status === 'DISBURSED' ||
    app.status === 'SETTLED' ||
    app.status === 'PAYOUT_FAILED' ||
    app.status === 'TERMS_EXPIRED'
  ) {
    currentStepIndex = 4;
  } else if (
    app.status === 'PAYOUT_PENDING' ||
    app.status === 'PAYOUT_UNKNOWN'
  ) {
    currentStepIndex = 3;
  } else if (app.status === 'AWAITING_TERMS_ACCEPTANCE') {
    currentStepIndex = 2;
  } else if (isContractAutoApproved || app.lenderHandedOffAt) {
    currentStepIndex = 1;
  }

  const finalLabel =
    app.status === 'PAYOUT_FAILED'
      ? 'Giải ngân thất bại'
      : app.status === 'SETTLED'
        ? 'Đã tất toán'
        : app.status === 'TERMS_EXPIRED'
          ? 'Điều khoản hết hạn'
          : 'Đã giải ngân';

  const payoutStepLabel =
    app.status === 'PAYOUT_UNKNOWN' ? 'Đang đối soát' : 'Đang giải ngân';

  const steps = [
    { key: statusOrder[0], label: 'Đang phân tích' },
    {
      key: statusOrder[1],
      label: isContractAutoApproved
        ? 'FinTrust tự động duyệt'
        : 'Đã thẩm định',
    },
    { key: statusOrder[2], label: 'Chờ người vay chấp thuận' },
    { key: statusOrder[3], label: payoutStepLabel },
    { key: statusOrder[4], label: finalLabel },
  ];

  const disbursedAmount =
    receipt?.amountVnd ??
    app.payout?.disbursedAmountVnd ??
    (app.status === 'DISBURSED' || app.status === 'SETTLED'
      ? app.amountVnd
      : null);
  const payoutRef = receipt?.reference ?? app.payout?.reference ?? null;
  const payoutMask = receipt?.accountMask ?? app.payout?.accountMask ?? null;
  const payoutConfirmedAt =
    receipt?.confirmedAt ?? app.payout?.confirmedAt ?? null;

  // Build durable business timeline from server state + persisted inbox events
  const timeline: Array<{ id: string; title: string; detail?: string; at: string }> = [];
  if (app.submittedAt) {
    timeline.push({
      id: 'submitted',
      title: 'Người vay đã nộp hồ sơ',
      detail: `${formatVnd(app.amountVnd)} · ${app.termMonths} tháng`,
      at: app.submittedAt,
    });
  }
  if (app.decisions?.fintrust) {
    const src = DECISION_SOURCE_LABELS[app.decisions.fintrust.source];
    timeline.push({
      id: 'fintrust-dec',
      title:
        app.decisions.fintrust.source === 'CONTRACT_AUTOMATION'
          ? 'FinTrust tự động duyệt'
          : `FinTrust quyết định: ${app.decisions.fintrust.decision}`,
      detail: `Nguồn quyết định: ${src}`,
      at: app.decisions.fintrust.decidedAt,
    });
  }
  if (app.decisions?.bank) {
    const src = DECISION_SOURCE_LABELS[app.decisions.bank.source];
    timeline.push({
      id: 'bank-dec',
      title:
        app.decisions.bank.source === 'BANK_DELEGATION'
          ? 'Chấp thuận tự động theo ủy quyền Giải ngân tự động'
          : `Tổ chức quyết định: ${app.decisions.bank.decision}`,
      detail: `Nguồn quyết định: ${src}`,
      at: app.decisions.bank.decidedAt,
    });
  }
  if (app.status === 'DISBURSED' || app.status === 'SETTLED') {
    timeline.push({
      id: 'disbursed',
      title: 'Giải ngân thành công',
      detail: `${disbursedAmount != null ? formatVnd(disbursedAmount) : formatVnd(app.amountVnd)}${payoutRef ? ` · Mã ${payoutRef}` : ''}`,
      at: payoutConfirmedAt ?? app.updatedAt ?? app.submittedAt ?? '',
    });
  } else if (app.status === 'PAYOUT_UNKNOWN') {
    timeline.push({
      id: 'payout-unknown',
      title: 'Giải ngân đang đối soát',
      detail: 'Cần Admin đối soát giao dịch giải ngân.',
      at: app.updatedAt ?? '',
    });
  } else if (app.status === 'PAYOUT_FAILED') {
    timeline.push({
      id: 'payout-failed',
      title: 'Giải ngân thất bại',
      detail: app.payout?.failureReason ?? 'Giao dịch giải ngân không thành công.',
      at: app.updatedAt ?? '',
    });
  }

  for (const ev of inboxEvents) {
    const meta = getInboxEventMeta(ev.event);
    timeline.push({
      id: `inbox-${ev.id}`,
      title: ev.title ?? meta.title,
      detail: ev.summary ?? `Sự kiện inbox: ${ev.event}`,
      at: ev.createdAt,
    });
  }

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Tiến trình phê duyệt và giải ngân tự động"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Zap size={17} color="var(--ft-primary)" aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: '1rem' }}>
            Tiến trình &amp; Trạng thái giải ngân
          </h3>
          {isContractAutoApproved && (
            <Badge tone="success">FinTrust tự động duyệt</Badge>
          )}
          {isAutoMode && <Badge tone="info">Giải ngân tự động</Badge>}
        </div>
        <Badge tone={APP_STATUS_META[app.status].tone}>
          {APP_STATUS_META[app.status].label}
        </Badge>
      </div>

      {/* Decision Source Summary */}
      {(isContractAutoApproved || isAutoMode) && (
        <div
          className="ft-row"
          style={{
            gap: 14,
            flexWrap: 'wrap',
            fontSize: '0.8125rem',
            color: 'var(--ft-text-secondary)',
          }}
        >
          {isContractAutoApproved && (
            <span className="ft-row" style={{ gap: 6 }}>
              <ShieldCheck size={14} color="var(--ft-primary)" aria-hidden="true" />
              <strong>Nguồn quyết định:</strong> Contract (CONTRACT_AUTOMATION)
            </span>
          )}
          {isAutoMode && (
            <span>
              <strong>Chế độ:</strong> Giải ngân tự động (AUTO · không cần duyệt
              tay)
            </span>
          )}
        </div>
      )}

      {/* 5-step visual progress bar */}
      <ol
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
          gap: 8,
        }}
      >
        {steps.map((s, idx) => {
          const isDone = idx < currentStepIndex;
          const isCurrent = idx === currentStepIndex;
          const isFailFinal =
            idx === 4 &&
            (app.status === 'PAYOUT_FAILED' || app.status === 'TERMS_EXPIRED');
          const borderColor = isFailFinal
            ? 'var(--ft-danger, #dc2626)'
            : isDone || isCurrent
              ? 'var(--ft-primary)'
              : 'var(--ft-border)';
          const bg = isFailFinal
            ? 'rgba(220, 38, 38, 0.08)'
            : isCurrent
              ? 'rgba(4, 120, 87, 0.08)'
              : isDone
                ? 'var(--ft-bg-subtle)'
                : '#ffffff';
          return (
            <li
              key={s.key}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: `1.5px solid ${borderColor}`,
                background: bg,
                fontSize: '0.75rem',
                fontWeight: isCurrent ? 700 : 500,
              }}
            >
              <div className="ft-row" style={{ gap: 6 }}>
                {isFailFinal ? (
                  <AlertTriangle
                    size={13}
                    color="var(--ft-danger, #dc2626)"
                    aria-hidden="true"
                  />
                ) : isDone || (idx === 4 && app.status === 'DISBURSED') ? (
                  <CheckCircle2
                    size={13}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    size={13}
                    color="var(--ft-text-muted)"
                    aria-hidden="true"
                  />
                )}
                <span>{s.label}</span>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Durable Disbursement Result Card */}
      {(app.status === 'DISBURSED' || app.status === 'SETTLED') &&
        disbursedAmount != null && (
          <div
            className="ft-alert ft-alert-success"
            role="status"
            style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
          >
            <strong>
              Kết quả giải ngân thành công: {formatVnd(disbursedAmount)}
            </strong>
            <span style={{ fontSize: '0.8125rem' }}>
              {payoutMask ? `Tài khoản nhận: ${payoutMask}` : ''}
              {payoutRef ? ` · Mã giao dịch: ${payoutRef}` : ''}
              {payoutConfirmedAt
                ? ` · Xác nhận lúc: ${formatDateTime(payoutConfirmedAt)}`
                : ''}
            </span>
          </div>
        )}

      {/* Durable Event History (reloaded from server/inbox) */}
      {timeline.length > 0 && (
        <div className="ft-stack-xs">
          <strong style={{ fontSize: '0.8125rem' }}>
            Lịch sử sự kiện nghiệp vụ ({timeline.length})
          </strong>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'grid',
              gap: 6,
            }}
          >
            {timeline.map((item) => (
              <li
                key={item.id}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid var(--ft-border)',
                  background: 'var(--ft-bg-subtle)',
                  fontSize: '0.8125rem',
                }}
              >
                <div className="ft-row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong>{item.title}</strong>
                  {item.at && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--ft-text-muted)',
                      }}
                    >
                      {formatDateTime(item.at)}
                    </span>
                  )}
                </div>
                {item.detail && (
                  <div style={{ color: 'var(--ft-text-secondary)', marginTop: 2 }}>
                    {item.detail}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
