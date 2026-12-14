import { useBackgroundRefresh, usePageScroll, usePageSnapshot } from '../../../hooks/usePageSnapshot';
import { LendingDashboardPanel } from '../../portal/LendingDashboardPanel';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Building2,
  Clock,
  Eye,
  FileText,
  Package,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { FtsFloorBadge } from '../../../components/FtsFloorBadge';
import { Badge, OrgStatusBadge } from '../../../components/StatusBadge';
import { useSession } from '../../../context/SessionContext';
import { getApplicationStatusMeta, formatShortAppCode } from '../../../services/adminDashboardAdapter';
import { v2Phase04Client } from '../../../services/v2Phase04Client';
import { v2Phase06Client } from '../../../services/v2Phase06Client';
import type { V2Application } from '../../../types/v2Phase06';
import { cleanDisplayText, formatCleanPersonName } from '../../../utils/displayText';
import { formatDate, formatVnd } from '../../../utils/format';
import { OrganizationReview } from '../../portal/OrganizationReview';
import { LenderControlShell } from './LenderControlShell';

export function LenderOverviewPanel() {
  const { session, cachedOrganization } = useSession();
  const isStaff = session?.role === 'LENDER_STAFF';

  const [cached, setApplications] = usePageSnapshot<V2Application[] | null>('lender-overview-apps', null);
  const applications = cached ?? [];
  usePageScroll('lender-overview', cached !== null);
  const [syncError, setSyncError] = useState('');
  const [publishedPackagesCount, setPublishedPackagesCount] = usePageSnapshot<number>('lender-overview-packages-count', 0);
  const [activeMembersCount, setActiveMembersCount] = usePageSnapshot<number>('lender-overview-members-count', 0);
  const [unreadCount, setUnreadCount] = usePageSnapshot<number>('lender-overview-unread-count', 0);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    const [appsRes, inboxRes, pkgRes, membersRes] = await Promise.all([
      v2Phase06Client.lender.listApplications(),
      v2Phase06Client.inbox.list(),
      !isStaff
        ? v2Phase04Client.lender.listPackageVersions()
        : Promise.resolve(null),
      !isStaff
        ? v2Phase04Client.lender.listMembers()
        : Promise.resolve(null),
    ]);

    if (appsRes.ok) {
      setApplications(appsRes.data);
      setSyncError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(appsRes.error.code)) {
        setApplications(null);
        setPublishedPackagesCount(0);
        setActiveMembersCount(0);
        setUnreadCount(0);
        setLoading(false);
        setSyncError(appsRes.error.message);
        return;
      }
      setSyncError(appsRes.error.message);
    }
    if (inboxRes.ok) {
      setUnreadCount(inboxRes.data.filter((i) => !i.readAt).length);
    }
    if (pkgRes && pkgRes.ok) {
      setPublishedPackagesCount(
        pkgRes.data.filter((p) => p.status === 'PUBLISHED').length,
      );
    }
    if (membersRes && membersRes.ok) {
      setActiveMembersCount(
        membersRes.data.filter((m) => m.status === 'ACTIVE').length,
      );
    }
    setLoading(false);
  }, [isStaff, setApplications, setUnreadCount, setPublishedPackagesCount, setActiveMembersCount]);

  useBackgroundRefresh(loadOverview);

  const pendingBankCount = applications.filter(
    (a) => a.status === 'PENDING_BANK_CONFIRMATION',
  ).length;
  const recentApps = applications.slice(0, 6);

  return (
    <LenderControlShell
      breadcrumbLabel="Tổng quan"
      title="Tổng quan Tổ chức cho vay"
      subtitle={
        isStaff
          ? 'Theo dõi các hồ sơ được phân công và thông báo xử lý trong phạm vi công việc của bạn.'
          : 'Giám sát hồ sơ vay, gói vay công bố, nhân sự và trạng thái xác minh của tổ chức.'
      }
      unreadCount={unreadCount}
      headerRight={
        <button
          type="button"
          className="ft-acc-icon-btn"
          onClick={() => void loadOverview()}
          aria-label="Làm mới tổng quan tổ chức"
          title="Làm mới"
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      }
    >
      {/* Newly registered DRAFT organization banner (preserved for Owner onboarding) */}
      {cachedOrganization && (
        <section
          className="ft-acc-card ft-acc-enter"
          style={{ borderColor: '#CBD5E1' }}
          aria-label="Tổ chức của bạn"
        >
          <div className="ft-row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="ft-row" style={{ gap: 8 }}>
              <Building2 size={18} color="#047857" aria-hidden="true" />
              <strong>
                {cleanDisplayText(cachedOrganization.name) ||
                  cachedOrganization.name}
              </strong>
            </div>
            <OrgStatusBadge status={cachedOrganization.status} />
          </div>
          <p
            style={{
              margin: '8px 0 0',
              fontSize: '0.875rem',
              color: '#64748B',
            }}
          >
            Khi tổ chức ở trạng thái Bản nháp hoặc Chờ xác minh, các thao tác mở
            rộng như mời nhân sự và công bố gói vay sẽ kích hoạt ngay sau khi
            Quản trị FinTrust xác minh.
          </p>
        </section>
      )}

      {/* 4 Role-Aware KPI Cards */}
      {syncError && <p role="status">Chưa đồng bộ: {syncError}</p>}
      {loading && !cached ? (
        <div className="ft-acc-kpi-grid" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ft-acc-skeleton" style={{ height: 112 }} />
          ))}
        </div>
      ) : (
        <div className="ft-acc-kpi-grid ft-acc-enter">
          <article className="ft-acc-kpi-card">
            <div className="ft-acc-kpi-top">
              <div className="ft-acc-kpi-icon tone-emerald">
                <FileText size={20} aria-hidden="true" />
              </div>
              <div>
                <div className="ft-acc-kpi-label">
                  {isStaff ? 'Hồ sơ được phân công' : 'Tổng hồ sơ vay'}
                </div>
                <div className="ft-acc-kpi-value">{applications.length}</div>
              </div>
            </div>
            <div className="ft-acc-kpi-foot tone-emerald">
              <Link to="/lender/applications">
                <ArrowRight size={14} aria-hidden="true" />
                <span>Xem danh sách hồ sơ</span>
              </Link>
            </div>
          </article>

          <article
            className={`ft-acc-kpi-card ${pendingBankCount > 0 ? 'is-warning' : ''}`}
          >
            <div className="ft-acc-kpi-top">
              <div className="ft-acc-kpi-icon tone-amber">
                <Clock size={20} aria-hidden="true" />
              </div>
              <div>
                <div className="ft-acc-kpi-label">Chờ tổ chức xác nhận</div>
                <div className="ft-acc-kpi-value">{pendingBankCount}</div>
              </div>
            </div>
            <div className="ft-acc-kpi-foot tone-amber">
              <Link to="/lender/applications">
                <ArrowRight size={14} aria-hidden="true" />
                <span>
                  {pendingBankCount > 0
                    ? 'Cần xem báo cáo & quyết định'
                    : 'Không có hồ sơ chờ quyết định'}
                </span>
              </Link>
            </div>
          </article>

          {!isStaff ? (
            <>
              <article className="ft-acc-kpi-card">
                <div className="ft-acc-kpi-top">
                  <div className="ft-acc-kpi-icon tone-emerald">
                    <Package size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="ft-acc-kpi-label">Gói vay đang công bố</div>
                    <div className="ft-acc-kpi-value">
                      {publishedPackagesCount}
                    </div>
                  </div>
                </div>
                <div className="ft-acc-kpi-foot tone-emerald">
                  <Link to="/lender/packages">
                    <ArrowRight size={14} aria-hidden="true" />
                    <span>Quản lý gói vay</span>
                  </Link>
                </div>
              </article>

              <article className="ft-acc-kpi-card">
                <div className="ft-acc-kpi-top">
                  <div className="ft-acc-kpi-icon tone-slate">
                    <Users size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="ft-acc-kpi-label">Nhân sự hoạt động</div>
                    <div className="ft-acc-kpi-value">{activeMembersCount}</div>
                  </div>
                </div>
                <div className="ft-acc-kpi-foot">
                  <Link to="/lender/staff">
                    <ArrowRight size={14} aria-hidden="true" />
                    <span>Quản lý nhân sự</span>
                  </Link>
                </div>
              </article>
            </>
          ) : (
            <>
              <article className="ft-acc-kpi-card">
                <div className="ft-acc-kpi-top">
                  <div className="ft-acc-kpi-icon tone-emerald">
                    <Bell size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="ft-acc-kpi-label">Thông báo chưa đọc</div>
                    <div className="ft-acc-kpi-value">{unreadCount}</div>
                  </div>
                </div>
                <div className="ft-acc-kpi-foot tone-emerald">
                  <Link to="/lender/activity">
                    <ArrowRight size={14} aria-hidden="true" />
                    <span>Mở hộp thư thông báo</span>
                  </Link>
                </div>
              </article>

              <article className="ft-acc-kpi-card">
                <div className="ft-acc-kpi-top">
                  <div className="ft-acc-kpi-icon tone-slate">
                    <ShieldCheck size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="ft-acc-kpi-label">Phạm vi quyền</div>
                    <div className="ft-acc-kpi-value" style={{ fontSize: '1.125rem' }}>
                      Nhân viên
                    </div>
                  </div>
                </div>
                <div className="ft-acc-kpi-foot">
                  Chỉ xem hồ sơ được phân công
                </div>
              </article>
            </>
          )}
        </div>
      )}

      {/* Recent Applications Table */}
      <section className="ft-acc-card ft-acc-enter" aria-labelledby="lender-recent-apps-title">
        <div className="ft-acc-card-header">
          <div>
            <div className="ft-acc-card-title-row">
              <FileText size={17} color="#047857" aria-hidden="true" />
              <h2 id="lender-recent-apps-title" className="ft-acc-card-title">
                {isStaff ? 'Hồ sơ được phân công gần đây' : 'Hồ sơ vay gần đây'}
              </h2>
            </div>
            <p className="ft-acc-card-sub">
              Mở chi tiết từng hồ sơ để xem báo cáo PDF và xử lý theo đúng vai trò.
            </p>
          </div>
          <Link
            to="/lender/applications"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.84375rem',
              fontWeight: 600,
              color: '#047857',
              textDecoration: 'none',
            }}
          >
            Xem tất cả
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        {recentApps.length === 0 ? (
          <div
            style={{
              padding: '24px 16px',
              textAlign: 'center',
              color: '#64748B',
              fontSize: '0.875rem',
              background: '#F8FAFC',
              borderRadius: 8,
              border: '1px dashed #CBD5E1',
            }}
          >
            Chưa có hồ sơ vay nào trong phạm vi hiển thị.
          </div>
        ) : (
          <div className="ft-acc-table-scroll">
            <table className="ft-acc-table">
              <thead>
                <tr>
                  <th>Mã hồ sơ</th>
                  <th>Người vay</th>
                  <th>Khoản vay</th>
                  <th>Kỳ hạn</th>
                  <th>Ngày nộp</th>
                  <th>Trạng thái</th>
                  <th style={{ textAlign: 'right' }}>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {recentApps.map((app) => {
                  const statusMeta = getApplicationStatusMeta(app.status);
                  return (
                    <tr key={app.id}>
                      <td>
                        <strong className="tabular-nums">
                          {formatShortAppCode(app.id)}
                        </strong>
                      </td>
                      <td>
                        {app.borrowerName
                          ? formatCleanPersonName(app.borrowerName)
                          : `Người vay #${app.id.slice(-4).toUpperCase()}`}
                      </td>
                      <td className="tabular-nums" style={{ fontWeight: 600 }}>
                        {formatVnd(app.amountVnd)}
                      </td>
                      <td className="tabular-nums">{app.termMonths} tháng</td>
                      <td className="tabular-nums" style={{ color: '#475569' }}>
                        {app.submittedAt ? formatDate(app.submittedAt) : '—'}
                      </td>
                      <td>
                        <div className="ft-stack-sm" style={{ gap: 4 }}>
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          <FtsFloorBadge assessment={app.ftsFloorAssessment} />
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          to={`/lender/applications/${encodeURIComponent(app.id)}`}
                          className="ft-btn ft-btn-outline ft-btn-sm"
                          style={{ minHeight: 32, padding: '4px 10px' }}
                        >
                          <Eye size={14} aria-hidden="true" />
                          <span>Xem chi tiết</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Organization Verification & Profile Summary for Owner / Manager */}
      {!isStaff && <OrganizationReview scope="lender" />}
      <LendingDashboardPanel scope="lender" />
    </LenderControlShell>
  );
}
