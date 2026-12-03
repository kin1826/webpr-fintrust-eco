import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { apiClient } from '../../services/apiClient';
import type { LoanApplication } from '../../types/contracts';
import { formatDateTime, formatVnd } from '../../utils/format';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { DataTable, type ColumnDef } from '../../components/DataTable';
import {
  ApplicationStatusBadge,
  WorkProgressBadge,
} from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

export function LenderApplicationsPage() {
  const { session } = useSession();
  const [applications, setApplications] = useState<LoanApplication[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [qInput, setQInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(
    async (qValue: string, statusValue: string) => {
      setLoading(true);
      setError(null);
      const [appsRes, namesRes] = await Promise.all([
        apiClient.lender.listApplications({
          q: qValue || undefined,
          status: statusValue,
        }),
        apiClient.lender.getOrgMemberNames(),
      ]);

      if (!appsRes.ok) {
        setError(appsRes.error.message);
        setLoading(false);
        return;
      }
      setApplications(appsRes.data);
      if (namesRes.ok) {
        setMemberNames(namesRes.data);
      }
      setLoading(false);
    },
    [],
  );

  useEffect(() => {
    void loadApplications('', 'ALL');
  }, [loadApplications]);

  const handleFilterSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadApplications(qInput, statusFilter);
  };

  const columns: ColumnDef<LoanApplication>[] = [
    {
      key: 'id',
      header: 'Mã hồ sơ',
      render: (row) => (
        <Link
          to={`/lender/applications/${row.id}`}
          state={{ packageName: row.packageName }}
          style={{ fontWeight: 700 }}
        >
          <code>{row.id}</code>
        </Link>
      ),
    },
    {
      key: 'borrower',
      header: 'Người vay (giả lập)',
      render: (row) => <span>{row.borrowerLabel}</span>,
    },
    {
      key: 'package',
      header: 'Gói vay',
      render: (row) => <span>{row.packageName ?? row.packageId}</span>,
    },
    {
      key: 'amount',
      header: 'Số tiền & Kỳ hạn',
      render: (row) => (
        <div className="tabular-nums">
          <div style={{ fontWeight: 600 }}>
            {formatVnd(row.requestedAmountVnd)}
          </div>
          <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
            {row.termMonths} tháng
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Xét duyệt mẫu',
      render: (row) => <ApplicationStatusBadge status={row.status} />,
    },
    {
      key: 'progress',
      header: 'Tiến độ nội bộ',
      render: (row) => <WorkProgressBadge progress={row.workProgress} />,
    },
    {
      key: 'assignee',
      header: 'Phụ trách',
      render: (row) =>
        row.assigneeUserId ? (
          <span>{memberNames[row.assigneeUserId] ?? row.assigneeUserId}</span>
        ) : (
          <span style={{ color: 'var(--ft-text-muted)' }}>Chưa phân công</span>
        ),
    },
    {
      key: 'submittedAt',
      header: 'Ngày gửi',
      render: (row) => (
        <span className="tabular-nums">{formatDateTime(row.submittedAt)}</span>
      ),
    },
  ];

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Danh sách hồ sơ vay' },
      ]}
    >
      <div className="ft-stack-lg">
        <div className="ft-stack-sm" style={{ gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
            Danh sách hồ sơ vay (P0)
          </h1>
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            {session?.role === 'LENDER_STAFF'
              ? 'Hiển thị các hồ sơ đã được phân công riêng cho bạn trong tổ chức.'
              : 'Hiển thị toàn bộ hồ sơ thuộc tổ chức của bạn, bao gồm đơn gửi từ ứng dụng iOS.'}
          </p>
        </div>

        <form
          onSubmit={handleFilterSubmit}
          className="ft-card ft-card-pad"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'flex-end',
          }}
        >
          <div style={{ flex: '1 1 240px' }}>
            <FormField label="Tìm mã hồ sơ hoặc tên gói">
              {(props) => (
                <input
                  {...props}
                  type="search"
                  className="ft-input"
                  placeholder="Vd: APP-HD-1001..."
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                />
              )}
            </FormField>
          </div>

          <div style={{ flex: '0 1 220px' }}>
            <FormField label="Trạng thái xét duyệt">
              {(props) => (
                <select
                  {...props}
                  className="ft-select"
                  value={statusFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStatusFilter(next);
                    void loadApplications(qInput, next);
                  }}
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="SUBMITTED">Mới gửi</option>
                  <option value="ASSESSING">Đang thẩm định</option>
                  <option value="DECISION_PENDING">Chờ quyết định</option>
                  <option value="APPROVED">Đã duyệt</option>
                  <option value="REJECTED">Từ chối</option>
                </select>
              )}
            </FormField>
          </div>

          <Button type="submit">
            <Search size={16} aria-hidden="true" />
            Tìm kiếm
          </Button>
        </form>

        {loading ? (
          <LoadingState label="Đang tải danh sách hồ sơ..." />
        ) : error ? (
          <ErrorState
            description={error}
            onRetry={() => loadApplications(qInput, statusFilter)}
          />
        ) : applications.length === 0 ? (
          <EmptyState
            title="Chưa có hồ sơ phù hợp"
            description="Thử xóa bộ lọc hoặc gửi hồ sơ mẫu mới từ ứng dụng iOS để kiểm tra."
            action={
              (qInput || statusFilter !== 'ALL') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQInput('');
                    setStatusFilter('ALL');
                    void loadApplications('', 'ALL');
                  }}
                >
                  Xem tất cả hồ sơ
                </Button>
              )
            }
          />
        ) : (
          <DataTable
            caption="Danh sách hồ sơ vay của tổ chức"
            rows={applications}
            columns={columns}
            getRowKey={(r) => r.id}
          />
        )}
      </div>
    </PortalGuard>
  );
}
