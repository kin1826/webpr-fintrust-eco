import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Blocks,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Eye,
  FileCheck2,
  FileCode2,
  FileText,
  Layers,
  Server,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FtsFloorBadge } from '../../../components/FtsFloorBadge';
import { Badge, RoleBadge } from '../../../components/StatusBadge';
import type { V2Session } from '../../../types/v2Auth';
import {
  getApplicationStatusMeta,
  type BlockchainMonitorData,
  type PendingApplicationRow,
  type RecentActivityItem,
  type ServiceHealthStatus,
  type SystemServiceItem,
} from '../../../services/adminDashboardAdapter';
import { formatCleanPersonName } from '../../../utils/displayText';
import { formatDate, formatDateTime, formatVnd } from '../../../utils/format';

function getFtsBadgeColors(score: number | null): {
  bg: string;
  color: string;
} {
  if (score === null) return { bg: '#F1F5F9', color: '#64748B' };
  if (score >= 85) return { bg: '#ECFDF5', color: '#047857' };
  if (score >= 70) return { bg: '#ECFDF5', color: '#059669' };
  if (score >= 55) return { bg: '#F1F5F9', color: '#334155' };
  if (score >= 40) return { bg: '#FFFBEB', color: '#B45309' };
  return { bg: '#FEF2F2', color: '#B91C1C' };
}

function getHealthPillClass(status: ServiceHealthStatus): string {
  switch (status) {
    case 'ONLINE':
      return 'is-online';
    case 'DEGRADED':
      return 'is-degraded';
    case 'OFFLINE':
      return 'is-offline';
    default:
      return 'is-neutral';
  }
}

export function BlockchainMonitorCard({
  blockchain,
}: {
  blockchain: BlockchainMonitorData;
}) {
  const isConnected = blockchain.status === 'CONNECTED';
  const metrics = [
    {
      label: 'Bằng chứng đã xử lý',
      value:
        blockchain.totalTransactions !== null
          ? blockchain.totalTransactions.toLocaleString('vi-VN')
          : '—',
      icon: <ArrowLeftRight size={16} aria-hidden="true" />,
    },
    {
      label: 'Tỷ lệ thành công',
      value:
        blockchain.successRatePct !== null
          ? `${blockchain.successRatePct.toFixed(1)}%`
          : '—',
      icon: <Shield size={16} aria-hidden="true" />,
    },
    {
      label: 'Smart Contract',
      value:
        blockchain.activeContracts !== null
          ? String(blockchain.activeContracts).padStart(2, '0')
          : '—',
      icon: <FileCode2 size={16} aria-hidden="true" />,
    },
    {
      label: 'Bằng chứng đã xác nhận',
      value:
        blockchain.attestations !== null
          ? blockchain.attestations.toLocaleString('vi-VN')
          : '—',
      icon: <FileCheck2 size={16} aria-hidden="true" />,
    },
    {
      label: 'Capital Reservations',
      value:
        blockchain.capitalReservations !== null
          ? blockchain.capitalReservations.toLocaleString('vi-VN')
          : '—',
      icon: <Layers size={16} aria-hidden="true" />,
    },
    {
      label: 'Chờ xác nhận',
      value:
        blockchain.pendingTransactions !== null
          ? String(blockchain.pendingTransactions).padStart(2, '0')
          : '—',
      icon: <Clock size={16} aria-hidden="true" />,
    },
  ];

  return (
    <section
      id="section-blockchain"
      className="ft-acc-blockchain-card ft-acc-enter"
      aria-labelledby="acc-blockchain-title"
    >
      <div className="ft-acc-card-header" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 9,
              background: '#EEF2F6',
              color: '#142638',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Blocks size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="acc-blockchain-title" className="ft-acc-card-title">
              Blockchain Monitor
            </h2>
            <p className="ft-acc-card-sub">
              {blockchain.network} — Theo dõi giao dịch và trạng thái Smart Contract.
            </p>
          </div>
        </div>

        <span
          className={`ft-acc-status-pill ${isConnected ? 'is-online' : 'is-neutral'}`}
        >
          <span className={`ft-acc-dot ${isConnected ? 'is-pulse' : ''}`} />
          {blockchain.statusLabel}
        </span>
      </div>

      <div className="ft-acc-blockchain-grid">
        {metrics.map((m) => (
          <div key={m.label} className="ft-acc-bc-metric">
            <div className="ft-acc-bc-icon">{m.icon}</div>
            <div>
              <div className="ft-acc-bc-lbl">{m.label}</div>
              <div className="ft-acc-bc-val">{m.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          marginTop: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          fontSize: '0.78125rem',
          color: '#64748B',
        }}
      >
        <span>{blockchain.note}</span>
        <span>
          Đồng bộ gần nhất:{' '}
          <strong>
            {blockchain.lastSyncedAt
              ? formatDateTime(blockchain.lastSyncedAt)
              : 'Chưa đồng bộ'}
          </strong>
        </span>
      </div>
    </section>
  );
}

export function PendingApplicationsTable({
  rows,
}: {
  rows: PendingApplicationRow[];
}) {
  return (
    <section
      className="ft-acc-card ft-acc-enter"
      aria-labelledby="acc-pending-table-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <FileText size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-pending-table-title" className="ft-acc-card-title">
              Hồ sơ cần xử lý
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Mở chi tiết từng hồ sơ để đọc báo cáo PDF phiên bản hiện hành và thực hiện thẩm định đúng quy trình.
          </p>
        </div>

        <Link
          to="/admin/review-queue"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.84375rem',
            fontWeight: 600,
            color: '#047857',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          Xem tất cả
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {rows.length === 0 ? (
        <div
          style={{
            padding: '28px 16px',
            textAlign: 'center',
            color: '#64748B',
            fontSize: '0.875rem',
            background: '#F8FAFC',
            borderRadius: 8,
            border: '1px dashed #CBD5E1',
          }}
        >
          Hiện không có hồ sơ vay nào đang chờ Quản trị FinTrust thẩm định.
        </div>
      ) : (
        <div className="ft-acc-table-scroll">
          <table className="ft-acc-table">
            <thead>
              <tr>
                <th>Mã hồ sơ</th>
                <th>Người vay</th>
                <th>Điểm FTS</th>
                <th>Khoản vay</th>
                <th>Gói vay / Mục đích</th>
                <th>Ngày nộp</th>
                <th>Trạng thái</th>
                <th style={{ textAlign: 'right' }}>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const statusMeta = getApplicationStatusMeta(row.status);
                const ftsColors = getFtsBadgeColors(row.ftsScore);
                return (
                  <tr key={row.id}>
                    <td>
                      <strong className="tabular-nums">{row.shortCode}</strong>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{row.borrowerName}</div>
                      <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                        {row.organizationName}
                      </div>
                    </td>
                    <td>
                      <span
                        className="ft-acc-fts-chip"
                        style={{
                          background: ftsColors.bg,
                          color: ftsColors.color,
                        }}
                      >
                        {row.ftsScore !== null ? `${row.ftsScore} / 100` : 'Chưa có'}
                      </span>
                    </td>
                    <td className="tabular-nums" style={{ fontWeight: 600 }}>
                      {formatVnd(row.amountVnd)}
                    </td>
                    <td>{row.purposeOrPackage}</td>
                    <td className="tabular-nums" style={{ color: '#475569' }}>
                      {row.submittedAt ? formatDate(row.submittedAt) : '—'}
                    </td>
                    <td>
                      <div className="ft-stack-sm" style={{ gap: 4 }}>
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                        <FtsFloorBadge assessment={row.ftsFloorAssessment} />
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        to={`/admin/applications/${row.id}`}
                        className="ft-btn ft-btn-outline ft-btn-sm"
                        style={{ minHeight: 32, padding: '4px 10px' }}
                        aria-label={`Xem chi tiết và thẩm định hồ sơ ${row.shortCode}`}
                      >
                        <Eye size={14} aria-hidden="true" />
                        <span>Thẩm định</span>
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
  );
}

export function RecentActivityTimeline({
  activities,
}: {
  activities: RecentActivityItem[];
}) {
  return (
    <section
      className="ft-acc-card ft-acc-enter"
      aria-labelledby="acc-activities-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <Activity size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-activities-title" className="ft-acc-card-title">
              Hoạt động gần đây
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Sự kiện mới nhất từ hộp thư thông báo.
          </p>
        </div>

        <Link
          to="/admin/inbox"
          style={{
            fontSize: '0.8125rem',
            fontWeight: 600,
            color: '#047857',
            textDecoration: 'none',
          }}
        >
          Hộp thư →
        </Link>
      </div>

      {activities.length === 0 ? (
        <div
          style={{
            padding: '24px 14px',
            textAlign: 'center',
            color: '#64748B',
            fontSize: '0.875rem',
            background: '#F8FAFC',
            borderRadius: 8,
          }}
        >
          Chưa có sự kiện hệ thống mới trong phiên này.
        </div>
      ) : (
        <div className="ft-acc-timeline">
          {activities.map((item) => {
            const isOrg = item.kind === 'organization';
            const content = (
              <>
                <div
                  className="ft-acc-timeline-icon"
                  style={{
                    background: isOrg ? '#EFF6FF' : '#ECFDF5',
                    color: isOrg ? '#2563EB' : '#047857',
                  }}
                >
                  {isOrg ? (
                    <Building2 size={16} aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <strong style={{ fontSize: '0.875rem', color: '#0F172A' }}>
                      {item.title}
                    </strong>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: '#64748B',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      color: '#64748B',
                      marginTop: 2,
                    }}
                  >
                    {item.description}
                  </div>
                </div>
              </>
            );

            return item.to ? (
              <Link
                key={item.id}
                to={item.to}
                className="ft-acc-timeline-item"
              >
                {content}
              </Link>
            ) : (
              <div key={item.id} className="ft-acc-timeline-item">
                {content}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SystemHealthMonitorCard({
  services,
}: {
  services: SystemServiceItem[];
}) {
  const getServiceIcon = (id: string) => {
    switch (id) {
      case 'backend-api':
        return <Server size={16} aria-hidden="true" />;
      case 'database':
        return <Database size={16} aria-hidden="true" />;
      case 'stellar-rpc':
        return <Blocks size={16} aria-hidden="true" />;
      case 'notification-service':
        return <Bell size={16} aria-hidden="true" />;
      case 'auth-service':
        return <ShieldCheck size={16} aria-hidden="true" />;
      default:
        return <Cpu size={16} aria-hidden="true" />;
    }
  };

  return (
    <section
      className="ft-acc-card ft-acc-enter"
      aria-labelledby="acc-system-health-title"
    >
      <div className="ft-acc-card-header">
        <div>
          <div className="ft-acc-card-title-row">
            <Activity size={17} color="#047857" aria-hidden="true" />
            <h2 id="acc-system-health-title" className="ft-acc-card-title">
              Tình trạng hệ thống
            </h2>
          </div>
          <p className="ft-acc-card-sub">
            Trạng thái thực tế xác minh từ Health Check API và phiên hiện hành.
          </p>
        </div>
      </div>

      <div className="ft-acc-service-list">
        {services.map((svc) => (
          <div key={svc.id} className="ft-acc-service-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  color: svc.status === 'ONLINE' ? '#047857' : '#64748B',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                {getServiceIcon(svc.id)}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0F172A' }}>
                  {svc.name}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                  {svc.description}
                  {svc.latencyMs !== null ? ` · ${svc.latencyMs}ms` : ''}
                </div>
              </div>
            </div>

            <span className={`ft-acc-status-pill ${getHealthPillClass(svc.status)}`}>
              <span
                className={`ft-acc-dot ${svc.status === 'ONLINE' ? 'is-pulse' : ''}`}
              />
              {svc.statusLabel}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function AdminProfileModal({
  open,
  session,
  expiresAt,
  onClose,
}: {
  open: boolean;
  session: V2Session | null;
  expiresAt: string | null;
  onClose: () => void;
}) {
  if (!open || !session) return null;

  return (
    <div
      className="ft-acc-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="ft-acc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acc-profile-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <ShieldCheck size={20} color="#047857" aria-hidden="true" />
            <h2
              id="acc-profile-modal-title"
              style={{ margin: 0, fontSize: '1.0625rem' }}
            >
              Thông tin phiên &amp; Bảo mật Quản trị
            </h2>
          </div>
          <button
            type="button"
            className="ft-acc-icon-btn"
            aria-label="Đóng hộp thoại thông tin phiên"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.875rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: '#64748B' }}>Tài khoản hiển thị</span>
            <strong>{formatCleanPersonName(session.displayName)}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: '#64748B' }}>Vai trò</span>
            <RoleBadge role={session.role} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: '#64748B' }}>Phạm vi phân quyền</span>
            <span>Toàn nền tảng FinTrust</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: '#64748B' }}>Mã định danh (UUID)</span>
            <code style={{ fontSize: '0.78rem' }}>{session.userId}</code>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ color: '#64748B' }}>Xác minh email / OTP</span>
            <Badge tone={session.emailVerified ? 'success' : 'warning'}>
              {session.emailVerified
                ? 'Email đã xác minh'
                : 'Chưa bật OTP xác minh email'}
            </Badge>
          </div>
          {expiresAt && (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ color: '#64748B' }}>Thời hạn phiên</span>
              <strong className="tabular-nums">{formatDateTime(expiresAt)}</strong>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
