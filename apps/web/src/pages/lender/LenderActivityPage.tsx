import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Bell, RotateCcw, Wallet } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { apiClient } from '../../services/apiClient';
import type {
  Notification,
  Organization,
  RepaymentView,
} from '../../types/contracts';
import { formatDate, formatDateTime, formatVnd } from '../../utils/format';
import { Button } from '../../components/Button';
import { Badge, DemoDataBadge, OrgStatusBadge } from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function LenderActivityPage() {
  const { session } = useSession();
  const [org, setOrg] = useState<Organization | null>(null);
  const [loans, setLoans] = useState<RepaymentView[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [orgRes, loansRes, notifRes] = await Promise.all([
      apiClient.lender.getOrganization(),
      apiClient.lender.listLoans(),
      apiClient.lender.listNotifications(),
    ]);

    if (orgRes.ok) {
      setOrg(orgRes.data);
    }

    if (!loansRes.ok || !notifRes.ok) {
      const msg =
        (!loansRes.ok && loansRes.error.message) ||
        (!notifRes.ok && notifRes.error.message) ||
        'Không thể tải dữ liệu khoản vay và thông báo.';
      setError(msg);
      setLoading(false);
      return;
    }

    setLoans(loansRes.data);
    setNotifications(notifRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Khoản vay & Thông báo' },
      ]}
    >
      {loading ? (
        <LoadingState label="Đang tải khoản vay, lịch kỳ trả và thông báo từ API..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadActivity} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <div className="ft-row">
                <Activity
                  size={22}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                  Khoản vay, Kỳ trả &amp; Thông báo{' '}
                  {org ? `— ${org.name}` : ''}
                </h1>
                {org && <OrgStatusBadge status={org.status} />}
                <DemoDataBadge />
              </div>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                {session?.role === 'LENDER_STAFF'
                  ? 'Staff chỉ xem khoản vay gắn với hồ sơ được phân công và thông báo của chính phiên hiện tại.'
                  : 'Owner/Manager xem toàn bộ khoản vay thuộc tổ chức và thông báo riêng của phiên hiện tại.'}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={loadActivity}>
              <RotateCcw size={15} aria-hidden="true" />
              Làm mới
            </Button>
          </div>

          <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
            {/* Area 1: Loans & Repayments */}
            <section
              className="ft-card ft-card-pad ft-stack-md"
              aria-labelledby="loans-repayments-heading"
            >
              <div className="ft-row">
                <Wallet
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2
                  id="loans-repayments-heading"
                  style={{ margin: 0, fontSize: '1.125rem' }}
                >
                  Khoản vay &amp; Lịch kỳ trả ({loans.length})
                </h2>
              </div>

              {loans.length === 0 ? (
                <EmptyState
                  title="Chưa có khoản vay nào trong phạm vi"
                  description="Chưa có khoản vay nào thuộc tổ chức hoặc hồ sơ được phân công cho bạn."
                />
              ) : (
                <div className="ft-stack-md">
                  {loans.map(({ loan, repayments }) => (
                    <article
                      key={loan.id}
                      style={{
                        padding: 14,
                        borderRadius: 'var(--ft-radius-md)',
                        border: '1px solid var(--ft-border)',
                        backgroundColor: 'var(--ft-bg)',
                      }}
                      className="ft-stack-sm"
                    >
                      <div className="ft-row-between">
                        <div>
                          <strong>
                            <code>{loan.id}</code>
                          </strong>
                          <div style={{ fontSize: '0.8125rem' }}>
                            Hồ sơ:{' '}
                            <Link
                              to={`/lender/applications/${loan.applicationId}`}
                            >
                              <code>{loan.applicationId}</code>
                            </Link>
                          </div>
                        </div>
                        <Badge
                          tone={
                            loan.status === 'SETTLED'
                              ? 'success'
                              : loan.status === 'OVERDUE'
                                ? 'danger'
                                : 'info'
                          }
                        >
                          {loan.status}
                        </Badge>
                      </div>

                      <div className="tabular-nums" style={{ fontWeight: 700 }}>
                        Gốc: {formatVnd(loan.principalVnd)}
                      </div>

                      <div className="ft-table-wrap" tabIndex={0}>
                        <table
                          className="ft-table"
                          style={{ minWidth: 360, fontSize: '0.875rem' }}
                        >
                          <thead>
                            <tr>
                              <th>Đến hạn</th>
                              <th>Số tiền</th>
                              <th>Trạng thái</th>
                            </tr>
                          </thead>
                          <tbody>
                            {repayments.map((rep) => (
                              <tr key={rep.id}>
                                <td className="tabular-nums">
                                  {formatDate(rep.dueAt)}
                                </td>
                                <td className="tabular-nums">
                                  {formatVnd(rep.amountVnd)}
                                </td>
                                <td>
                                  <Badge
                                    tone={
                                      rep.status === 'PAID'
                                        ? 'success'
                                        : rep.status === 'OVERDUE'
                                          ? 'danger'
                                          : 'warning'
                                    }
                                  >
                                    {rep.status}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Area 2: Notifications */}
            <section
              className="ft-card ft-card-pad ft-stack-md"
              aria-labelledby="notifications-heading"
            >
              <div className="ft-row">
                <Bell
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2
                  id="notifications-heading"
                  style={{ margin: 0, fontSize: '1.125rem' }}
                >
                  Thông báo của phiên ({notifications.length})
                </h2>
              </div>

              {notifications.length === 0 ? (
                <EmptyState
                  title="Chưa có thông báo cho phiên hiện tại"
                  description="Thông báo được lọc đúng theo userId và orgId của phiên đang đăng nhập."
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
                        {n.kind ? (
                          <Badge tone="info">{n.kind}</Badge>
                        ) : (
                          <Badge tone="neutral">Thông báo</Badge>
                        )}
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
                            to={`/lender/applications/${n.targetId}`}
                            style={{ fontSize: '0.8125rem', fontWeight: 600 }}
                          >
                            Xem hồ sơ {n.targetId} →
                          </Link>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </PortalGuard>
  );
}
