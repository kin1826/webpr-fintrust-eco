import { AlertCircle, RefreshCw, Wallet } from 'lucide-react';
import type { AdminDateRangeKey } from '../../../services/adminDashboardAdapter';
import type { V2AdminRevenueSummary } from '../../../types/v2LendingDashboard';
import { labelForAdminRangeKey } from '../../../utils/adminRevenue';
import { formatVnd } from '../../../utils/format';

export interface FinTrustRevenueCardProps {
  revenue: V2AdminRevenueSummary | null;
  loading: boolean;
  error: string | null;
  source: 'api' | 'fixture' | null;
  rangeKey: AdminDateRangeKey;
  dateRange?: { from: string; to: string } | null;
  onRetry?: () => void;
}

export function FinTrustRevenueCard({
  revenue,
  loading,
  error,
  source,
  rangeKey,
  dateRange,
  onRetry,
}: FinTrustRevenueCardProps) {
  const rangeLabel = labelForAdminRangeKey(rangeKey);
  const rangeDetail = dateRange ? `${dateRange.from} → ${dateRange.to}` : null;

  return (
    <section
      className="ft-acc-card ft-acc-revenue-card ft-acc-enter"
      aria-labelledby="ft-acc-revenue-heading"
    >
      <div className="ft-acc-card-header ft-acc-revenue-header">
        <div className="ft-acc-card-title-row">
          <div className="ft-acc-kpi-icon tone-emerald">
            <Wallet size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="ft-acc-revenue-heading" className="ft-acc-card-title">
              Doanh thu FinTrust
            </h2>
            <p className="ft-acc-card-sub">
              Kỳ lọc: {rangeLabel}
              {rangeDetail ? ` (${rangeDetail})` : ''}
            </p>
          </div>
        </div>

        <div className="ft-acc-revenue-badges">
          {!loading && revenue && source === 'api' && (
            <span className="ft-acc-revenue-pill is-live">Live API</span>
          )}
          {!loading && revenue && source === 'fixture' && (
            <span className="ft-acc-revenue-pill is-fixture">Fixture</span>
          )}
          {!loading && !revenue && (
            <span className="ft-acc-revenue-pill is-unavailable">
              Chưa có số liệu
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div
          className="ft-acc-revenue-grid"
          aria-busy="true"
          aria-label="Đang tải doanh thu FinTrust"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="ft-acc-skeleton"
              style={{ height: 84 }}
            />
          ))}
        </div>
      ) : !revenue ? (
        <div className="ft-acc-revenue-empty" role="alert">
          <div className="ft-acc-revenue-empty-main">
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              <strong>Chưa tải được số liệu doanh thu FinTrust</strong>
              <p>
                {error ||
                  'API Tổng quan Admin chưa trả về dữ liệu doanh thu (revenue) cho kỳ lọc hiện tại.'}
              </p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              className="ft-acc-revenue-retry"
              onClick={onRetry}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Thử tải lại</span>
            </button>
          )}
        </div>
      ) : (
        <div className="ft-acc-revenue-grid">
          <div className="ft-acc-revenue-metric is-primary">
            <div className="ft-acc-revenue-label">Tổng đã thu</div>
            <div className="ft-acc-revenue-value tabular-nums">
              {formatVnd(revenue.totalCollectedVnd)}
            </div>
            <div className="ft-acc-revenue-note">
              Hoa hồng đã thu + Phí AutoPay đã thu
            </div>
          </div>

          <div className="ft-acc-revenue-metric">
            <div className="ft-acc-revenue-label">Hoa hồng đã thu</div>
            <div className="ft-acc-revenue-value tabular-nums">
              {formatVnd(revenue.commissionReceivedVnd)}
            </div>
            <div className="ft-acc-revenue-note">
              Đã ghi nhận thực thu trong kỳ
            </div>
          </div>

          <div className="ft-acc-revenue-metric">
            <div className="ft-acc-revenue-label">Phí AutoPay đã thu</div>
            <div className="ft-acc-revenue-value tabular-nums">
              {formatVnd(revenue.autopayFeeReceivedVnd)}
            </div>
            <div className="ft-acc-revenue-note">
              Phí dịch vụ AutoPay đã thu
            </div>
          </div>

          <div
            className={`ft-acc-revenue-metric ${
              revenue.commissionOutstandingVnd > 0 ? 'is-pending' : ''
            }`}
          >
            <div className="ft-acc-revenue-label">Hoa hồng còn phải thu</div>
            <div className="ft-acc-revenue-value tabular-nums">
              {formatVnd(revenue.commissionOutstandingVnd)}
            </div>
            <div className="ft-acc-revenue-note">
              Chưa cộng vào Tổng đã thu
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
