import { LendingDashboardPanel } from '../../portal/LendingDashboardPanel';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ErrorState } from '../../../components/StateBlocks';
import { useSession } from '../../../context/SessionContext';
import {
  fetchAdminDashboardData,
  type AdminDashboardData,
} from '../../../services/adminDashboardAdapter';
import { AdminControlShell } from './AdminControlShell';
import {
  BlockchainMonitorCard,
  RecentActivityTimeline,
  SystemHealthMonitorCard,
} from './AdminOperationalSections';

export function AdminMonitoringView() {
  const { session, authMode } = useSession();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminDashboardData(authMode, session);
      setData(result);
    } catch {
      setError('Không thể tải dữ liệu giám sát hệ thống FinTrust.');
    } finally {
      setLoading(false);
    }
  }, [authMode, session]);

  useEffect(() => {
    void loadMonitoring();
  }, [loadMonitoring]);

  const apiService = data?.services.find((s) => s.id === 'backend-api');
  const overallOnline = apiService?.status === 'ONLINE';

  return (
    <AdminControlShell
      breadcrumbLabel="Giám sát & Nhật ký"
      title="Giám sát hệ thống & Nhật ký kiểm toán"
      subtitle="Theo dõi trạng thái các dịch vụ lõi, kết nối Stellar/Soroban và nhật ký sự kiện quản trị theo thời gian thực."
      unreadCount={data?.unreadInboxCount ?? 0}
      overallOnline={Boolean(overallOnline)}
      headerRight={
        <button
          type="button"
          className="ft-acc-icon-btn"
          onClick={() => void loadMonitoring()}
          aria-label="Làm mới trạng thái giám sát"
          title="Làm mới"
        >
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      }
    >
      {error ? (
        <ErrorState
          description={error}
          onRetry={() => void loadMonitoring()}
        />
      ) : loading || !data ? (
        <>
          <div className="ft-acc-skeleton" style={{ height: 160 }} />
          <div className="ft-acc-bottom-row">
            <div className="ft-acc-skeleton" style={{ height: 280 }} />
            <div className="ft-acc-skeleton" style={{ height: 280 }} />
          </div>
        </>
      ) : (
        <>
          <BlockchainMonitorCard blockchain={data.blockchain} />
          <div className="ft-acc-bottom-row">
            <SystemHealthMonitorCard services={data.services} />
            <RecentActivityTimeline activities={data.recentActivities} />
          </div>
        </>
      )}
      <LendingDashboardPanel scope="admin" />
    </AdminControlShell>
  );
}
