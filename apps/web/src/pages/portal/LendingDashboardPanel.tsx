import { usePageScroll, usePageSnapshot, useBackgroundRefresh } from '../../hooks/usePageSnapshot';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Coins,
  Download,
  Filter,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { Badge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import {
  getDefaultDashboardDateRange,
  v2LendingDashboardClient,
} from '../../services/v2LendingDashboardClient';
import type {
  V2AdminDashboardData,
  V2LenderDashboardData,
} from '../../types/v2LendingDashboard';
import type { V2ApplicationStatus } from '../../types/v2Phase06';
import { formatDateTime, formatVnd } from '../../utils/format';
import {
  APP_STATUS_META,
  DECISION_SOURCE_LABELS,
} from '../../utils/lendingDemoMeta';

function getStatusMetaSafe(status: string) {
  return (
    APP_STATUS_META[status as V2ApplicationStatus] ?? {
      label: status,
      tone: 'neutral' as const,
    }
  );
}

export function LendingDashboardPanel({
  scope,
}: {
  scope: 'lender' | 'admin';
}) {
  const { session } = useSession();
  const { pushToast } = useToast();

  // LENDER_STAFF has no access to org-wide dashboard or Excel export
  const isStaffBlocked =
    scope === 'lender' && session?.role === 'LENDER_STAFF';

  const initialRange = getDefaultDashboardDateRange(30);
  const [fromDate, setFromDate] = usePageSnapshot(scope+'-dashboard-from', initialRange.from);
  const [toDate, setToDate] = usePageSnapshot(scope+'-dashboard-to', initialRange.to);
  const [organizationId, setOrganizationId] = usePageSnapshot(scope+'-dashboard-org', '');
  const dataKey = JSON.stringify([scope, fromDate, toDate, organizationId]);
  const [lenderData, setLenderData] = usePageSnapshot<V2LenderDashboardData | null>('lender-dash:'+dataKey, null);
  const [adminData, setAdminData] = usePageSnapshot<V2AdminDashboardData | null>('admin-analytics:'+dataKey, null);
  usePageScroll(scope+'-lending-dashboard', Boolean(scope === 'admin' ? adminData : lenderData));
  const [loading, setLoading] = useState(!isStaffBlocked);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const isRangeInvalid = Boolean(fromDate && toDate && fromDate >= toDate);

  const load = useCallback(async () => {
    if (isStaffBlocked) return;
    if (fromDate && toDate && fromDate >= toDate) {
      setError('Ngày bắt đầu (từ ngày) phải nhỏ hơn ngày kết thúc (đến ngày).');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const query = {
      from: fromDate || undefined,
      to: toDate || undefined,
      organizationId:
        scope === 'admin' && organizationId ? organizationId : undefined,
    };
    if (scope === 'admin') {
      const res = await v2LendingDashboardClient.getAdminDashboard(query);
      if (res.ok) {
        setAdminData(res.data);
      } else {
        setError(res.error.message);
        if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(res.error.code)) { setAdminData(null); setLenderData(null); }
      }
    } else {
      const res = await v2LendingDashboardClient.getLenderDashboard(query);
      if (res.ok) {
        setLenderData(res.data);
      } else {
        setError(res.error.message);
        if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(res.error.code)) { setAdminData(null); setLenderData(null); }
      }
    }
    setLoading(false);
  }, [fromDate, isStaffBlocked, organizationId, scope, toDate, setAdminData, setLenderData]);

  useBackgroundRefresh(load);

  const applyPresetDays = (days: number) => {
    const next = getDefaultDashboardDateRange(days);
    setFromDate(next.from);
    setToDate(next.to);
  };

  const handleExportXlsx = async () => {
    if (isRangeInvalid) {
      pushToast('Khoảng ngày lọc không hợp lệ để xuất Excel.', 'error');
      return;
    }
    setExporting(true);
    const query = {
      from: fromDate || undefined,
      to: toDate || undefined,
      organizationId:
        scope === 'admin' && organizationId ? organizationId : undefined,
    };
    const res =
      scope === 'admin'
        ? await v2LendingDashboardClient.exportAdminDashboardXlsx(query)
        : await v2LendingDashboardClient.exportLenderDashboardXlsx(query);
    setExporting(false);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    if (
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function' &&
      typeof document !== 'undefined'
    ) {
      const url = URL.createObjectURL(res.data.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.data.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    pushToast(
      `Đã xuất file Excel ${res.data.filename} (${res.data.source === 'api' ? 'Live API' : 'Fixture'}).`,
      'success',
    );
  };

  if (isStaffBlocked) {
    return null;
  }

  const activeData = scope === 'admin' ? adminData : lenderData;
  const rows = activeData?.items ?? [];
  const statusEntries = activeData
    ? Object.entries(activeData.applications.byStatus).sort(([a], [b]) =>
        a.localeCompare(b),
      )
    : [];

  return (
    <section
      className="ft-card ft-card-pad ft-stack-md"
      aria-label={
        scope === 'admin'
          ? 'Thống kê giải ngân và hoa hồng FinTrust'
          : 'Thống kê giải ngân tổ chức cho vay'
      }
    >
      {/* Header & Actions */}
      <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <BarChart3 size={18} color="var(--ft-primary)" aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            {scope === 'admin'
              ? 'Theo dõi giải ngân & Hoa hồng nền tảng'
              : 'Theo dõi giải ngân & Hiệu suất tổ chức'}
          </h2>
          {activeData && (
            <Badge tone={activeData.source === 'api' ? 'success' : 'warning'}>
              {activeData.source === 'api'
                ? 'Live API'
                : 'Fixture (dữ liệu mô phỏng)'}
            </Badge>
          )}
        </div>

        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || isRangeInvalid}
            onClick={() => void load()}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={exporting || loading || isRangeInvalid}
            onClick={() => void handleExportXlsx()}
          >
            <Download size={14} aria-hidden="true" />
            {exporting ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
          </Button>
        </div>
      </div>

      {/* Filters (from inclusive, to exclusive, optional Admin org filter) */}
      <div
        className="ft-row"
        style={{
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 12px',
          borderRadius: 8,
          background: 'var(--ft-bg-subtle)',
          border: '1px solid var(--ft-border)',
          alignItems: 'flex-end',
        }}
      >
        <div className="ft-row" style={{ gap: 6, alignItems: 'center' }}>
          <Filter
            size={14}
            color="var(--ft-text-secondary)"
            aria-hidden="true"
          />
          <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
            Bộ lọc:
          </span>
        </div>

        <label style={{ fontSize: '0.75rem', display: 'grid', gap: 4 }}>
          <span>Từ ngày (bao gồm)</span>
          <input
            type="date"
            className="ft-input"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={{ padding: '4px 8px', fontSize: '0.8125rem' }}
          />
        </label>

        <label style={{ fontSize: '0.75rem', display: 'grid', gap: 4 }}>
          <span>Đến ngày (không bao gồm)</span>
          <input
            type="date"
            className="ft-input"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={{ padding: '4px 8px', fontSize: '0.8125rem' }}
          />
        </label>

        {scope === 'admin' && adminData && (
          <label style={{ fontSize: '0.75rem', display: 'grid', gap: 4 }}>
            <span>Tổ chức cho vay</span>
            <select
              className="ft-select"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              style={{
                padding: '5px 8px',
                fontSize: '0.8125rem',
                minWidth: 180,
              }}
            >
              <option value="">Tất cả tổ chức</option>
              {adminData.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="ft-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => applyPresetDays(7)}
          >
            7 ngày
          </Button>
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => applyPresetDays(30)}
          >
            30 ngày
          </Button>
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => applyPresetDays(90)}
          >
            90 ngày
          </Button>
          {organizationId && (
            <Button
              size="sm"
              variant="ghost"
              type="button"
              onClick={() => setOrganizationId('')}
            >
              Tất cả tổ chức
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="ft-alert ft-alert-danger" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading && !(scope === 'admin' ? adminData : lenderData) ? (
        <p
          role="status"
          style={{ margin: 0, color: 'var(--ft-text-secondary)' }}
        >
          Đang tải thống kê giải ngân...
        </p>
      ) : !activeData ? null : (
        <>
          {/* KPI Summary Grid mapped directly from Backend applications/payouts/loans/ledger */}
          <div className="ft-grid ft-grid-4" style={{ gap: 12 }}>
            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div
                style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}
              >
                Tổng hồ sơ trong kỳ
              </div>
              <strong className="tabular-nums" style={{ fontSize: '1.25rem' }}>
                {activeData.applications.total}
              </strong>
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Kỳ: {activeData.range.from} → {activeData.range.to}
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div
                style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}
              >
                Giải ngân đã xác nhận
              </div>
              <strong
                className="tabular-nums"
                style={{ fontSize: '1.25rem', color: 'var(--ft-primary)' }}
              >
                {formatVnd(activeData.payouts.confirmedVnd)}
              </strong>
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                {activeData.payouts.confirmedCount} lệnh giải ngân thành công
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div
                style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}
              >
                Khoản vay đang mở / tất toán
              </div>
              <strong className="tabular-nums" style={{ fontSize: '1.25rem' }}>
                {activeData.loans.activeCount} / {activeData.loans.settledCount}
              </strong>
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                {activeData.loans.activeCount} đang hiệu lực ·{' '}
                {activeData.loans.settledCount} đã tất toán
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{
                background:
                  activeData.loans.overdueInstallments > 0 ||
                  activeData.totals.payoutUnknown > 0 ||
                  activeData.totals.payoutFailed > 0
                    ? 'rgba(245, 158, 11, 0.08)'
                    : 'var(--ft-bg-subtle)',
              }}
            >
              <div
                style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}
              >
                Kỳ quá hạn / Trễ hạn &amp; Đối soát
              </div>
              <strong className="tabular-nums" style={{ fontSize: '1.25rem' }}>
                {activeData.loans.overdueInstallments} /{' '}
                {activeData.loans.lateInstallments}
              </strong>
              <div
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                {activeData.totals.payoutUnknown} đối soát ·{' '}
                {activeData.totals.payoutFailed} lỗi chi
              </div>
            </div>
          </div>

          {/* Application Status Breakdown from applications.byStatus */}
          <div
            className="ft-stack-xs"
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--ft-border)',
              background: '#ffffff',
            }}
          >
            <strong style={{ fontSize: '0.875rem' }}>
              Phân bố trạng thái hồ sơ ({activeData.applications.total})
            </strong>
            {statusEntries.length === 0 ? (
              <p
                style={{
                  margin: 0,
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Chưa có hồ sơ nào trong khoảng thời gian {activeData.range.from}{' '}
                đến {activeData.range.to}.
              </p>
            ) : (
              <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {statusEntries.map(([status, count]) => {
                  const meta = getStatusMetaSafe(status);
                  return (
                    <Badge key={status} tone={meta.tone}>
                      {`${meta.label}: ${count}`}
                    </Badge>
                  );
                })}
              </div>
            )}
          </div>

          {/* Admin Commission Breakdown (50 bps) */}
          {scope === 'admin' && adminData && (
            <div
              className="ft-stack-sm"
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                border: '1px solid var(--ft-border)',
                background: 'rgba(4, 120, 87, 0.04)',
              }}
            >
              <div
                className="ft-row-between"
                style={{ flexWrap: 'wrap', gap: 8 }}
              >
                <div className="ft-row" style={{ gap: 8 }}>
                  <Coins
                    size={16}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <strong style={{ fontSize: '0.9375rem' }}>
                    Hoa hồng FinTrust ({adminData.commission.rateBps} bps ·
                    0,50% half-up trên giải ngân xác nhận)
                  </strong>
                </div>
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--ft-text-secondary)',
                  }}
                >
                  Phí AutoPay tham chiếu: {formatVnd(adminData.autopayFeeVnd)}
                </span>
              </div>
              <div className="ft-grid ft-grid-4" style={{ gap: 10 }}>
                <div>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Phát sinh (Accrued)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.accruedVnd)}
                  </strong>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Đã thu (Received)
                  </div>
                  <strong
                    className="tabular-nums"
                    style={{ color: 'var(--ft-primary)' }}
                  >
                    {formatVnd(adminData.commission.receivedVnd)}
                  </strong>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Còn phải thu (Outstanding)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.outstandingVnd)}
                  </strong>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--ft-text-muted)',
                    }}
                  >
                    Đảo ngược (Reversed)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.reversedVnd)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Disbursement & Application Detail Table */}
          <div className="ft-stack-xs">
            <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: '0.875rem' }}>
                {scope === 'admin' && activeData.itemsSource === 'review_queue_api'
                  ? `Hồ sơ chờ xử lý trong kỳ (${rows.length})`
                  : `Danh sách hồ sơ trong kỳ (${rows.length})`}
              </strong>
              <span
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--ft-text-muted)',
                }}
              >
                Nguồn danh sách:{' '}
                <code>{activeData.itemsSource}</code>
              </span>
            </div>

            {rows.length === 0 ? (
              <p
                style={{
                  margin: 0,
                  padding: '16px',
                  borderRadius: 8,
                  background: 'var(--ft-bg-subtle)',
                  color: 'var(--ft-text-secondary)',
                  fontSize: '0.875rem',
                }}
              >
                Không có hồ sơ chi tiết nào trong khoảng thời gian / bộ lọc đã
                chọn.
              </p>
            ) : (
              <div className="ft-table-wrap">
                <table className="ft-table">
                  <thead>
                    <tr>
                      <th>Hồ sơ &amp; Người vay</th>
                      {scope === 'admin' && <th>Tổ chức</th>}
                      <th>Giải ngân thực tế</th>
                      <th>Chế độ &amp; Nguồn quyết định</th>
                      <th>Trạng thái</th>
                      <th>Cập nhật</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const statusMeta = getStatusMetaSafe(r.status);
                      const detailPath =
                        scope === 'admin'
                          ? `/admin/applications/${encodeURIComponent(r.applicationId)}`
                          : `/lender/applications/${encodeURIComponent(r.applicationId)}`;
                      return (
                        <tr key={r.applicationId}>
                          <td>
                            <Link to={detailPath}>
                              <code>{r.applicationId.slice(0, 14)}…</code>
                            </Link>
                            <div
                              style={{
                                fontSize: '0.8125rem',
                                color: 'var(--ft-text-secondary)',
                              }}
                            >
                              {r.borrowerName}
                            </div>
                          </td>
                          {scope === 'admin' && <td>{r.organizationName}</td>}
                          <td className="tabular-nums">
                            <strong>
                              {r.disbursedAmountVnd != null
                                ? formatVnd(r.disbursedAmountVnd)
                                : '—'}
                            </strong>
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--ft-text-muted)',
                              }}
                            >
                              Đề nghị: {formatVnd(r.requestedAmountVnd)}
                            </div>
                          </td>
                          <td>
                            <div className="ft-stack-xs" style={{ gap: 4 }}>
                              <Badge
                                tone={
                                  r.disbursementMode === 'AUTO'
                                    ? 'info'
                                    : 'neutral'
                                }
                              >
                                {r.disbursementMode}
                              </Badge>
                              {r.fintrustDecisionSource && (
                                <span style={{ fontSize: '0.75rem' }}>
                                  FT:{' '}
                                  {
                                    DECISION_SOURCE_LABELS[
                                      r.fintrustDecisionSource
                                    ]
                                  }
                                </span>
                              )}
                              {r.bankDecisionSource && (
                                <span style={{ fontSize: '0.75rem' }}>
                                  Bank:{' '}
                                  {DECISION_SOURCE_LABELS[r.bankDecisionSource]}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <Badge tone={statusMeta.tone}>
                              {statusMeta.label}
                            </Badge>
                          </td>
                          <td style={{ fontSize: '0.8125rem' }}>
                            {formatDateTime(r.updatedAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
