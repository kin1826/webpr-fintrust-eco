import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ClipboardList, RotateCcw } from 'lucide-react';
import { Button } from '../../components/Button';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';
import { Badge } from '../../components/StatusBadge';
import { useLegacySession as useSession } from '../../services/LegacySessionContext';
import { apiClient } from '../../services/apiClient';
import type { AuditLog, Notification } from '../../types/contracts';
import { formatDateTime } from '../../utils/format';
import { FullDemoShell } from '../FullDemoShell';

export function FullDemoNotificationsPage() {
  const { session } = useSession();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const notifRes = await apiClient.notifications.list();
    if (!notifRes.ok) {
      setError(notifRes.error.message);
      setLoading(false);
      return;
    }
    setNotifications(notifRes.data);

    if (session?.role === 'PLATFORM_ADMIN') {
      const auditRes = await apiClient.admin.listAuditLogs();
      if (auditRes.ok) {
        setAuditLogs(auditRes.data);
      }
    } else {
      setAuditLogs([]);
    }
    setLoading(false);
  }, [session?.role]);

  useEffect(() => {
    if (session) {
      void loadData();
    } else {
      setLoading(false);
    }
  }, [session, loadData]);

  return (
    <FullDemoShell title="Phase 10–13: Thông báo & Audit (API)">
      {!session ? (
        <ForbiddenState
          title="Vui lòng chọn phiên để xem thông báo"
          description="Thông báo được lọc theo userId và tổ chức của phiên hiện tại."
        />
      ) : loading ? (
        <LoadingState label="Đang tải thông báo từ API..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadData} />
      ) : (
        <div className="ft-stack-md">
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="outline" size="sm" onClick={loadData}>
              <RotateCcw size={15} aria-hidden="true" />
              Làm mới
            </Button>
          </div>

          <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row">
                <Bell
                  size={19}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Thông báo của phiên ({notifications.length})
                </h2>
              </div>

              {notifications.length === 0 ? (
                <EmptyState
                  title="Không có thông báo cho phiên hiện tại"
                  description="Thông báo báo cáo AI song song, duyệt khoản vay và giải ngân được lọc theo phiên hiện tại."
                />
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {notifications.map((n) => (
                    <li
                      key={n.id}
                      style={{
                        padding: 12,
                        borderRadius: 'var(--ft-radius-sm)',
                        border: '1px solid var(--ft-border)',
                        backgroundColor: 'var(--ft-bg)',
                      }}
                      className="ft-stack-sm"
                    >
                      <div className="ft-row-between">
                        <Badge tone="info">{n.kind ?? 'THÔNG BÁO'}</Badge>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          {formatDateTime(n.createdAt)}
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.9375rem' }}>
                        {n.message}
                      </p>
                      {n.targetId && (
                        <div>
                          <Link
                            to={
                              session.role === 'PLATFORM_ADMIN'
                                ? `/full-demo/admin/applications/${n.targetId}`
                                : `/full-demo/lender/applications/${n.targetId}`
                            }
                            className="ft-btn ft-btn-outline ft-btn-sm"
                          >
                            Mở hồ sơ {n.targetId}
                          </Link>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="ft-card ft-card-pad ft-stack-md">
              <div className="ft-row">
                <ClipboardList
                  size={19}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Nhật ký kiểm toán (Admin API)
                </h2>
              </div>

              {session.role !== 'PLATFORM_ADMIN' ? (
                <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                  Nhật ký kiểm toán tổng hợp chỉ hiển thị khi chọn phiên
                  Platform Admin.
                </p>
              ) : auditLogs.length === 0 ? (
                <EmptyState
                  title="Chưa có nhật ký kiểm toán"
                  description="Các thao tác duyệt và giải ngân sẽ ghi vào audit log."
                />
              ) : (
                <ul
                  style={{
                    listStyle: 'none',
                    margin: 0,
                    padding: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {auditLogs.slice(0, 20).map((a) => (
                    <li
                      key={a.id}
                      style={{
                        padding: 10,
                        borderRadius: 'var(--ft-radius-sm)',
                        border: '1px solid var(--ft-border)',
                        backgroundColor: 'var(--ft-bg)',
                      }}
                      className="ft-stack-sm"
                    >
                      <div className="ft-row-between">
                        <Badge tone="info">{a.action}</Badge>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          {formatDateTime(a.createdAt)}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.875rem' }}>
                        Target: <code>{a.targetId}</code> • Actor:{' '}
                        <code>{a.actorId}</code>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </FullDemoShell>
  );
}
