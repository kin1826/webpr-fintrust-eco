import { useCallback, useEffect, useState } from 'react';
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
import { v2LendingDashboardClient } from '../../services/v2LendingDashboardClient';
import type {
  V2AdminDashboardData,
  V2LenderDashboardData,
} from '../../types/v2LendingDashboard';
import { formatDateTime, formatVnd } from '../../utils/format';
import {
  APP_STATUS_META,
  DECISION_SOURCE_LABELS,
} from '../../utils/lendingDemoMeta';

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

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [lenderData, setLenderData] = useState<V2LenderDashboardData | null>(
    null,
  );
  const [adminData, setAdminData] = useState<V2AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(!isStaffBlocked);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (isStaffBlocked) return;
    setLoading(true);
    setError('');
    const query = {
      from: fromDate || undefined,
      to: toDate || undefined,
      organizationId: scope === 'admin' && organizationId ? organizationId : undefined,
    };
    if (scope === 'admin') {
      const res = await v2LendingDashboardClient.getAdminDashboard(query);
      if (res.ok) {
        setAdminData(res.data);
      } else {
        setError(res.error.message);
      }
    } else {
      const res = await v2LendingDashboardClient.getLenderDashboard(query);
      if (res.ok) {
        setLenderData(res.data);
      } else {
        setError(res.error.message);
      }
    }
    setLoading(false);
  }, [fromDate, isStaffBlocked, organizationId, scope, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportXlsx = async () => {
    setExporting(true);
    const query = {
      from: fromDate || undefined,
      to: toDate || undefined,
      organizationId: scope === 'admin' && organizationId ? organizationId : undefined,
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
      `Đã xuất file Excel ${res.data.filename} (${res.data.source === 'api' ? 'API trực tiếp' : 'Fixture'}).`,
      'success',
    );
  };

  if (isStaffBlocked) {
    return null;
  }

  const activeData = scope === 'admin' ? adminData : lenderData;
  const totals = activeData?.totals;
  const rows = activeData?.items ?? [];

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
            <Badge tone={activeData.source === 'api' ? 'success' : 'info'}>
              {activeData.source === 'api'
                ? 'Live API'
                : 'Fixture (chờ READY BE-04..06)'}
            </Badge>
          )}
        </div>

        <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={exporting || loading}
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
          <Filter size={14} color="var(--ft-text-secondary)" aria-hidden="true" />
          <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>Bộ lọc:</span>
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
              style={{ padding: '5px 8px', fontSize: '0.8125rem', minWidth: 180 }}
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

        {(fromDate || toDate || organizationId) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setFromDate('');
              setToDate('');
              setOrganizationId('');
            }}
          >
            Xóa lọc
          </Button>
        )}
      </div>

      {error && (
        <div className="ft-alert ft-alert-danger" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
          Đang tải thống kê giải ngân...
        </p>
      ) : !totals ? null : (
        <>
          {/* KPI Summary Grid */}
          <div className="ft-grid ft-grid-4" style={{ gap: 12 }}>
            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Tổng hồ sơ (AUTO / MANUAL)
              </div>
              <strong style={{ fontSize: '1.25rem' }}>
                {totals.applications}
              </strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-secondary)' }}>
                {totals.autoCount} AUTO · {totals.manualCount} MANUAL
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Tổng tiền đã giải ngân thực tế
              </div>
              <strong
                className="tabular-nums"
                style={{ fontSize: '1.25rem', color: 'var(--ft-primary)' }}
              >
                {formatVnd(totals.totalDisbursedVnd)}
              </strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-secondary)' }}>
                {totals.disbursed} đã giải ngân · {totals.settled} đã tất toán
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{ background: 'var(--ft-bg-subtle)' }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Chờ ký điều khoản / Đang giải ngân
              </div>
              <strong style={{ fontSize: '1.25rem' }}>
                {totals.awaitingTerms + totals.payoutPending}
              </strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-secondary)' }}>
                {totals.awaitingTerms} chờ ký · {totals.payoutPending} đang chi
              </div>
            </div>

            <div
              className="ft-card ft-card-pad"
              style={{
                background:
                  totals.payoutUnknown > 0 || totals.payoutFailed > 0
                    ? 'rgba(245, 158, 11, 0.08)'
                    : 'var(--ft-bg-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                Cần đối soát / Lỗi giải ngân
              </div>
              <strong style={{ fontSize: '1.25rem' }}>
                {totals.payoutUnknown + totals.payoutFailed}
              </strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-secondary)' }}>
                {totals.payoutUnknown} PAYOUT_UNKNOWN · {totals.payoutFailed}{' '}
                PAYOUT_FAILED
              </div>
            </div>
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
              <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="ft-row" style={{ gap: 8 }}>
                  <Coins size={16} color="var(--ft-primary)" aria-hidden="true" />
                  <strong style={{ fontSize: '0.9375rem' }}>
                    Hoa hồng FinTrust ({adminData.commission.rateBps} bps · 0,50%
                    half-up trên giải ngân xác nhận)
                  </strong>
                </div>
              </div>
              <div className="ft-grid ft-grid-4" style={{ gap: 10 }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                    Phát sinh (Accrued)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.accruedVnd)}
                  </strong>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                    Đã thu (Received)
                  </div>
                  <strong className="tabular-nums" style={{ color: 'var(--ft-primary)' }}>
                    {formatVnd(adminData.commission.receivedVnd)}
                  </strong>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                    Còn phải thu (Outstanding)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.outstandingVnd)}
                  </strong>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
                    Đảo ngược (Reversed)
                  </div>
                  <strong className="tabular-nums">
                    {formatVnd(adminData.commission.reversedVnd)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Disbursement & Decision Source Table */}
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
              Không có hồ sơ giải ngân nào trong khoảng thời gian / bộ lọc đã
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
                    const statusMeta = APP_STATUS_META[r.status];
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
                                FT: {DECISION_SOURCE_LABELS[r.fintrustDecisionSource]}
                              </span>
                            )}
                            {r.bankDecisionSource && (
                              <span style={{ fontSize: '0.75rem' }}>
                                Bank: {DECISION_SOURCE_LABELS[r.bankDecisionSource]}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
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
        </>
      )}
    </section>
  );
}
