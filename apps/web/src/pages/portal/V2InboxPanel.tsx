import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, ExternalLink, RefreshCw } from 'lucide-react';
import { Button } from '../../components/Button';
import { Badge } from '../../components/StatusBadge';
import { v2Phase06Client } from '../../services/v2Phase06Client';
import type { V2InboxItem, V2ReviewScope } from '../../types/v2Phase06';
import { formatDateTime } from '../../utils/format';

export function V2InboxPanel({ scope }: { scope: V2ReviewScope }) {
  const [items, setItems] = useState<V2InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    void v2Phase06Client.inbox.list().then((res) => {
      if (!active) return;
      if (res.ok) {
        setItems(res.data);
        setError('');
      } else {
        setError(res.error.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tick]);

  const handleMarkRead = async (item: V2InboxItem) => {
    if (item.readAt) return;
    setBusyId(item.id);
    const res = await v2Phase06Client.inbox.markRead(item.id);
    setBusyId(null);
    if (res.ok) {
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, ...res.data } : i)),
      );
    }
  };

  const unreadCount = items.filter((i) => !i.readAt).length;

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label="Hộp thư thông báo hồ sơ vay"
    >
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8 }}>
          <Bell size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            Hộp thư thông báo ({items.length})
          </h2>
          {unreadCount > 0 && (
            <Badge tone="warning">{`${unreadCount} chưa đọc`}</Badge>
          )}
        </div>

        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setTick((v) => v + 1);
          }}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      {loading ? (
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải hộp thư thông báo...
        </p>
      ) : error ? (
        <div className="ft-alert ft-alert-danger" role="alert">
          {error}
        </div>
      ) : items.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Chưa có thông báo nào trong phạm vi tài khoản hiện tại.
        </p>
      ) : (
        <div className="ft-stack-sm">
          {items.map((item) => {
            const targetPath =
              scope === 'admin'
                ? `/admin/applications/${encodeURIComponent(item.applicationId)}`
                : `/lender/applications/${encodeURIComponent(item.applicationId)}`;
            const isUnread = !item.readAt;
            return (
              <article
                key={item.id}
                className="ft-card ft-card-pad ft-row-between"
                style={{
                  backgroundColor: isUnread
                    ? 'var(--ft-mint-soft, #ecfdf5)'
                    : 'var(--ft-surface)',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div className="ft-stack-sm" style={{ gap: 4 }}>
                  <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <strong>
                      {item.title ??
                        (item.event === 'APPLICATION_ANALYZING'
                          ? 'FinTrust đang phân tích hồ sơ.'
                          : item.event === 'REPORT_READY'
                            ? 'Báo cáo thẩm định đã sẵn sàng'
                            : item.event)}
                    </strong>
                    {item.event === 'APPLICATION_ANALYZING' && (
                      <Badge tone="warning">Đang phân tích</Badge>
                    )}
                    {item.event === 'REPORT_READY' && (
                      <Badge tone="success">Đã bàn giao PDF</Badge>
                    )}
                    <Badge tone={isUnread ? 'info' : 'neutral'}>
                      {isUnread ? 'Chưa đọc' : 'Đã đọc'}
                    </Badge>
                  </div>
                  {item.summary && (
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.875rem',
                        color: 'var(--ft-text-secondary)',
                      }}
                    >
                      {item.summary}
                    </p>
                  )}
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Hồ sơ: <code>{item.applicationId}</code>
                    {item.reportId && (
                      <>
                        {' '}
                        · Báo cáo: <code>{item.reportId}</code>
                      </>
                    )}{' '}
                    · {formatDateTime(item.createdAt)}
                  </div>
                </div>

                <div className="ft-row" style={{ gap: 8 }}>
                  {isUnread && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => void handleMarkRead(item)}
                    >
                      <Check size={14} aria-hidden="true" />
                      Đánh dấu đã đọc
                    </Button>
                  )}
                  <Link
                    to={targetPath}
                    onClick={() => {
                      if (isUnread) void handleMarkRead(item);
                    }}
                    className="ft-btn ft-btn-primary ft-btn-sm"
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    Mở hồ sơ
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
