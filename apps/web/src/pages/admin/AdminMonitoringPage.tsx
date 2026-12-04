import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ClipboardList,
  Package,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { apiClient } from '../../services/apiClient';
import type {
  AdminPackageView,
  AuditLog,
  EffectivePackageStatus,
  MockTransaction,
  Organization,
  StaffMemberView,
} from '../../types/contracts';
import {
  formatAnnualRate,
  formatCompactVnd,
  formatDate,
  formatDateTime,
} from '../../utils/format';
import { Button } from '../../components/Button';
import { DataTable, type ColumnDef } from '../../components/DataTable';
import { FormField } from '../../components/FormField';
import {
  Badge,
  DemoDataBadge,
  PackageStatusBadge,
  RoleBadge,
  TransactionStatusBadge,
} from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/StateBlocks';

type MonitoringTab = 'members' | 'packages' | 'transactions' | 'auditLogs';

const AUDIT_ACTION_SUGGESTIONS = [
  'ORGANIZATION_SUBMITTED',
  'ORGANIZATION_APPROVE',
  'ORGANIZATION_APPROVED',
  'ORGANIZATION_REJECT',
  'ORGANIZATION_SUSPEND',
  'ORGANIZATION_REACTIVATE',
  'PACKAGE_CREATED',
  'PACKAGE_UPDATED',
  'PACKAGE_PUBLISH',
  'PACKAGE_PUBLISHED',
  'PACKAGE_PAUSE',
  'PACKAGE_RESUME',
  'PACKAGE_CLOSE',
  'APPLICATION_SUBMITTED',
  'APPLICATION_ASSIGNED',
  'APPLICATION_PROGRESS_UPDATED',
];

export function AdminMonitoringPage() {
  const [activeTab, setActiveTab] = useState<MonitoringTab>('members');
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [members, setMembers] = useState<StaffMemberView[]>([]);
  const [packages, setPackages] = useState<AdminPackageView[]>([]);
  const [transactions, setTransactions] = useState<MockTransaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Packages client filter
  const [pkgOrgFilter, setPkgOrgFilter] = useState('');
  const [pkgStatusFilter, setPkgStatusFilter] = useState<
    'ALL' | EffectivePackageStatus
  >('ALL');

  // Audit log server-side filter
  const [auditOrgFilter, setAuditOrgFilter] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadAllMonitoring = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAuditError(null);

    const [orgsRes, membersRes, pkgsRes, txRes, auditRes] = await Promise.all([
      apiClient.admin.listOrganizations(),
      apiClient.admin.listMembers(),
      apiClient.admin.listPackagesSummary(),
      apiClient.admin.listTransactions(),
      apiClient.admin.listAuditLogs(),
    ]);

    if (
      !orgsRes.ok ||
      !membersRes.ok ||
      !pkgsRes.ok ||
      !txRes.ok ||
      !auditRes.ok
    ) {
      const firstErr =
        (!orgsRes.ok && orgsRes.error.message) ||
        (!membersRes.ok && membersRes.error.message) ||
        (!pkgsRes.ok && pkgsRes.error.message) ||
        (!txRes.ok && txRes.error.message) ||
        (!auditRes.ok && auditRes.error.message) ||
        'Không thể tải dữ liệu giám sát Admin.';
      setError(firstErr);
      setLoading(false);
      return;
    }

    setOrgs(orgsRes.data);
    setMembers(membersRes.data);
    setPackages(pkgsRes.data);
    setTransactions(txRes.data);
    setAuditLogs(auditRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAllMonitoring();
  }, [loadAllMonitoring]);

  const fetchFilteredAuditLogs = async (orgIdVal: string, actionVal: string) => {
    setAuditLoading(true);
    setAuditError(null);
    const res = await apiClient.admin.listAuditLogs({
      orgId: orgIdVal || undefined,
      action: actionVal || undefined,
    });
    setAuditLoading(false);

    if (!res.ok) {
      setAuditError(res.error.message);
      return;
    }
    setAuditLogs(res.data);
  };

  const handleAuditFilterSubmit = (e: FormEvent) => {
    e.preventDefault();
    void fetchFilteredAuditLogs(auditOrgFilter, auditActionFilter);
  };

  const handleAuditReset = () => {
    setAuditOrgFilter('');
    setAuditActionFilter('');
    void fetchFilteredAuditLogs('', '');
  };

  const orgNameById = new Map(orgs.map((o) => [o.id, o.name]));

  const filteredPackages = packages.filter((pkg) => {
    if (pkgOrgFilter && pkg.orgId !== pkgOrgFilter) return false;
    if (pkgStatusFilter !== 'ALL' && pkg.effectiveStatus !== pkgStatusFilter) {
      return false;
    }
    return true;
  });

  const actionOptions = Array.from(
    new Set([
      ...AUDIT_ACTION_SUGGESTIONS,
      ...auditLogs.map((l) => l.action),
    ]),
  ).sort();

  const memberColumns: ColumnDef<StaffMemberView>[] = [
    {
      key: 'displayName',
      header: 'Tên hiển thị',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>{row.displayName}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.userId}</code>
          </span>
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email giả lập',
      render: (row) => <span>{row.email}</span>,
    },
    {
      key: 'org',
      header: 'Tổ chức',
      render: (row) => (
        <span>
          {orgNameById.get(row.orgId) ?? <code>{row.orgId}</code>}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Vai trò',
      render: (row) => <RoleBadge role={row.role} />,
    },
    {
      key: 'status',
      header: 'Trạng thái thành viên',
      render: (row) => (
        <Badge tone={row.status === 'ACTIVE' ? 'success' : 'danger'}>
          {row.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã thu hồi'}
        </Badge>
      ),
    },
  ];

  const packageColumns: ColumnDef<AdminPackageView>[] = [
    {
      key: 'name',
      header: 'Tên gói vay',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>{row.name}</strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.id}</code>
          </span>
        </div>
      ),
    },
    {
      key: 'org',
      header: 'Tổ chức',
      render: (row) => (
        <span>
          {row.organization?.name ??
            orgNameById.get(row.orgId) ?? <code>{row.orgId}</code>}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái hiệu lực',
      render: (row) => <PackageStatusBadge status={row.effectiveStatus} />,
    },
    {
      key: 'rate',
      header: 'Lãi suất năm',
      render: (row) => (
        <span className="tabular-nums" style={{ fontWeight: 600 }}>
          {formatAnnualRate(row.terms.annualRateBps)}
        </span>
      ),
    },
    {
      key: 'limits',
      header: 'Hạn mức & Kỳ hạn',
      render: (row) => (
        <div className="tabular-nums" style={{ fontSize: '0.875rem' }}>
          <div>
            {formatCompactVnd(row.terms.minAmountVnd)} –{' '}
            {formatCompactVnd(row.terms.maxAmountVnd)}
          </div>
          <div style={{ color: 'var(--ft-text-muted)' }}>
            {row.terms.minTermMonths}–{row.terms.maxTermMonths} tháng
          </div>
        </div>
      ),
    },
    {
      key: 'expiresAt',
      header: 'Hết hạn',
      render: (row) => <span>{formatDate(row.expiresAt)}</span>,
    },
  ];

  const transactionColumns: ColumnDef<MockTransaction>[] = [
    {
      key: 'reference',
      header: 'Mã chứng cứ (SIM-*)',
      render: (row) => (
        <div className="ft-stack-sm" style={{ gap: 2 }}>
          <strong>
            <code>{row.reference}</code>
          </strong>
          <span style={{ fontSize: '0.75rem', color: 'var(--ft-text-muted)' }}>
            <code>{row.id}</code>
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái mô phỏng',
      render: (row) => <TransactionStatusBadge status={row.status} />,
    },
    {
      key: 'applicationId',
      header: 'Mã hồ sơ liên kết',
      render: (row) => <code>{row.applicationId}</code>,
    },
    {
      key: 'org',
      header: 'Tổ chức',
      render: (row) => (
        <span>
          {orgNameById.get(row.orgId) ?? <code>{row.orgId}</code>}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Thời điểm ghi nhận',
      render: (row) => (
        <span className="tabular-nums">{formatDateTime(row.createdAt)}</span>
      ),
    },
  ];

  const auditColumns: ColumnDef<AuditLog>[] = [
    {
      key: 'createdAt',
      header: 'Thời gian',
      render: (row) => (
        <span className="tabular-nums">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      key: 'action',
      header: 'Hành động',
      render: (row) => (
        <Badge tone="info">{row.action}</Badge>
      ),
    },
    {
      key: 'org',
      header: 'Tổ chức',
      render: (row) => (
        <span>
          {orgNameById.get(row.orgId) ?? <code>{row.orgId}</code>}
        </span>
      ),
    },
    {
      key: 'actorId',
      header: 'Người thực hiện (Actor ID)',
      render: (row) => <code>{row.actorId}</code>,
    },
    {
      key: 'targetId',
      header: 'Đối tượng tác động (Target ID)',
      render: (row) => <code>{row.targetId}</code>,
    },
  ];

  const tabs: {
    id: MonitoringTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'members',
      label: 'Thành viên mẫu',
      count: members.length,
      icon: <Users size={16} aria-hidden="true" />,
    },
    {
      id: 'packages',
      label: 'Giám sát gói vay',
      count: packages.length,
      icon: <Package size={16} aria-hidden="true" />,
    },
    {
      id: 'transactions',
      label: 'Chứng cứ SIM-*',
      count: transactions.length,
      icon: <ShieldCheck size={16} aria-hidden="true" />,
    },
    {
      id: 'auditLogs',
      label: 'Nhật ký kiểm toán',
      count: auditLogs.length,
      icon: <ClipboardList size={16} aria-hidden="true" />,
    },
  ];

  return (
    <PortalGuard
      requiredPortal="admin"
      breadcrumbs={[
        { label: 'Admin Portal', to: '/admin' },
        { label: 'Giám sát & Nhật ký' },
      ]}
    >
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
                Giám sát nền tảng &amp; Nhật ký (Chỉ đọc)
              </h1>
              <DemoDataBadge />
            </div>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              Theo dõi thành viên mẫu, toàn bộ gói vay, tham chiếu chứng cứ{' '}
              <code>SIM-*</code> và audit log từ Admin API. Không hiển thị dữ
              liệu cá nhân hay điểm FHS của người vay.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadAllMonitoring}
            loading={loading}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {loading ? (
          <LoadingState label="Đang tải dữ liệu giám sát Admin..." />
        ) : error ? (
          <ErrorState description={error} onRetry={loadAllMonitoring} />
        ) : (
          <div className="ft-stack-md">
            {/* Tabs */}
            <div
              className="ft-row"
              role="tablist"
              aria-label="Các mục giám sát Admin"
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                const idx = tabs.findIndex((t) => t.id === activeTab);
                const nextIdx =
                  e.key === 'ArrowRight'
                    ? (idx + 1) % tabs.length
                    : (idx - 1 + tabs.length) % tabs.length;
                const nextId = tabs[nextIdx].id;
                setActiveTab(nextId);
                document.getElementById(`tab-${nextId}`)?.focus();
              }}
            >
              {tabs.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    className={`ft-btn ft-btn-sm ${
                      selected ? 'ft-btn-secondary' : 'ft-btn-outline'
                    }`}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: '0.75rem',
                        opacity: 0.85,
                      }}
                    >
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Members */}
            {activeTab === 'members' && (
              <section
                role="tabpanel"
                id="panel-members"
                aria-labelledby="tab-members"
                className="ft-stack-md"
              >
                {members.length === 0 ? (
                  <EmptyState
                    title="Chưa có thành viên tổ chức nào"
                    description="Danh sách thành viên mẫu đang trống."
                  />
                ) : (
                  <DataTable
                    caption="Danh sách thành viên mẫu của các tổ chức"
                    rows={members}
                    columns={memberColumns}
                    getRowKey={(r) => `${r.orgId}-${r.userId}`}
                  />
                )}
              </section>
            )}

            {/* Tab 2: Packages */}
            {activeTab === 'packages' && (
              <section
                role="tabpanel"
                id="panel-packages"
                aria-labelledby="tab-packages"
                className="ft-stack-md"
              >
                <div
                  className="ft-card ft-card-pad"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 12,
                    alignItems: 'flex-end',
                  }}
                >
                  <div style={{ flex: '1 1 220px' }}>
                    <FormField label="Lọc theo tổ chức">
                      {(props) => (
                        <select
                          {...props}
                          className="ft-select"
                          value={pkgOrgFilter}
                          onChange={(e) => setPkgOrgFilter(e.target.value)}
                        >
                          <option value="">Tất cả tổ chức</option>
                          {orgs.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                  </div>

                  <div style={{ flex: '1 1 220px' }}>
                    <FormField label="Trạng thái hiệu lực">
                      {(props) => (
                        <select
                          {...props}
                          className="ft-select"
                          value={pkgStatusFilter}
                          onChange={(e) =>
                            setPkgStatusFilter(
                              e.target.value as 'ALL' | EffectivePackageStatus,
                            )
                          }
                        >
                          <option value="ALL">Tất cả trạng thái</option>
                          <option value="OPEN">Đang mở</option>
                          <option value="DRAFT">Bản nháp</option>
                          <option value="PAUSED">Tạm dừng</option>
                          <option value="EXPIRED">Hết hạn</option>
                          <option value="CLOSED">Đã đóng</option>
                        </select>
                      )}
                    </FormField>
                  </div>

                  {(pkgOrgFilter || pkgStatusFilter !== 'ALL') && (
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => {
                        setPkgOrgFilter('');
                        setPkgStatusFilter('ALL');
                      }}
                    >
                      Xóa lọc
                    </Button>
                  )}
                </div>

                {filteredPackages.length === 0 ? (
                  <EmptyState
                    title="Không có gói vay khớp bộ lọc"
                    description="Thử chọn tất cả tổ chức hoặc trạng thái để xem toàn bộ gói."
                  />
                ) : (
                  <DataTable
                    caption="Giám sát toàn bộ gói vay trên hệ thống"
                    rows={filteredPackages}
                    columns={packageColumns}
                    getRowKey={(r) => r.id}
                  />
                )}
              </section>
            )}

            {/* Tab 3: Mock Transactions */}
            {activeTab === 'transactions' && (
              <section
                role="tabpanel"
                id="panel-transactions"
                aria-labelledby="tab-transactions"
                className="ft-stack-md"
              >
                <div className="ft-alert ft-alert-info">
                  <span>
                    <strong>Tham chiếu mô phỏng:</strong> Mã{' '}
                    <code>SIM-*</code> chỉ phục vụ minh họa kiểm chứng trong bản
                    demo, độc lập với trạng thái xét duyệt hồ sơ và không phản
                    ánh giao dịch tài chính thật.
                  </span>
                </div>

                {transactions.length === 0 ? (
                  <EmptyState
                    title="Chưa có chứng cứ mô phỏng nào"
                    description="Chưa có bản ghi chứng cứ SIM-* trong snapshot hiện tại."
                  />
                ) : (
                  <DataTable
                    caption="Danh sách chứng cứ mô phỏng SIM-*"
                    rows={transactions}
                    columns={transactionColumns}
                    getRowKey={(r) => r.id}
                  />
                )}
              </section>
            )}

            {/* Tab 4: Audit Logs */}
            {activeTab === 'auditLogs' && (
              <section
                role="tabpanel"
                id="panel-auditLogs"
                aria-labelledby="tab-auditLogs"
                className="ft-stack-md"
              >
                <form
                  onSubmit={handleAuditFilterSubmit}
                  className="ft-card ft-card-pad"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 12,
                    alignItems: 'flex-end',
                  }}
                >
                  <div style={{ flex: '1 1 220px' }}>
                    <FormField label="Lọc theo tổ chức (orgId)">
                      {(props) => (
                        <select
                          {...props}
                          className="ft-select"
                          value={auditOrgFilter}
                          onChange={(e) => setAuditOrgFilter(e.target.value)}
                        >
                          <option value="">Tất cả tổ chức</option>
                          {orgs.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} ({o.id})
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                  </div>

                  <div style={{ flex: '1 1 240px' }}>
                    <FormField label="Lọc theo hành động (action)">
                      {(props) => (
                        <select
                          {...props}
                          className="ft-select"
                          value={auditActionFilter}
                          onChange={(e) => setAuditActionFilter(e.target.value)}
                        >
                          <option value="">Tất cả hành động</option>
                          {actionOptions.map((act) => (
                            <option key={act} value={act}>
                              {act}
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                  </div>

                  <Button type="submit" loading={auditLoading}>
                    <Search size={16} aria-hidden="true" />
                    Lọc nhật ký
                  </Button>

                  {(auditOrgFilter || auditActionFilter) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleAuditReset}
                      disabled={auditLoading}
                    >
                      Xóa lọc
                    </Button>
                  )}
                </form>

                {auditLoading ? (
                  <LoadingState label="Đang lọc nhật ký kiểm toán..." />
                ) : auditError ? (
                  <ErrorState
                    description={auditError}
                    onRetry={() =>
                      fetchFilteredAuditLogs(auditOrgFilter, auditActionFilter)
                    }
                  />
                ) : auditLogs.length === 0 ? (
                  <EmptyState
                    title="Không có bản ghi nhật ký phù hợp"
                    description="Không tìm thấy sự kiện audit khớp điều kiện lọc đã chọn."
                    action={
                      (auditOrgFilter || auditActionFilter) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleAuditReset}
                        >
                          Xem toàn bộ nhật ký
                        </Button>
                      )
                    }
                  />
                ) : (
                  <DataTable
                    caption="Nhật ký kiểm toán (Audit Log)"
                    rows={auditLogs}
                    columns={auditColumns}
                    getRowKey={(r) => r.id}
                  />
                )}
              </section>
            )}
          </div>
        )}
      </div>
    </PortalGuard>
  );
}
