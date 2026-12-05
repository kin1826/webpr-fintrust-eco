import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  MailPlus,
  Package,
  Rocket,
  Send,
  UserX,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormField } from '../../components/FormField';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';
import {
  Badge,
  OrgStatusBadge,
  PackageStatusBadge,
  RoleBadge,
} from '../../components/StatusBadge';
import { useLegacySession as useSession } from '../../services/LegacySessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  Organization,
  OrganizationInvitation,
  PackageAction,
  PackageView,
  StaffMemberView,
} from '../../types/contracts';
import { formatAnnualRate, formatCompactVnd } from '../../utils/format';
import { FullDemoShell } from '../FullDemoShell';

export function FullDemoOrganizationPage() {
  const { session } = useSession();
  const { pushToast } = useToast();

  const [org, setOrg] = useState<Organization | null>(null);
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrg = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.lender.getOrganization();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setOrg(res.data);
      setSummary(res.data.summary);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session && session.role !== 'PLATFORM_ADMIN') {
      void loadOrg();
    } else {
      setLoading(false);
    }
  }, [session, loadOrg]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await apiClient.lender.submitOrganization({ summary });
    setSubmitting(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    setOrg(res.data);
    pushToast('Đã gửi hồ sơ xác minh tổ chức lên Admin FinTrust.', 'success');
  };

  return (
    <FullDemoShell title="Phase 03: Hồ sơ xác minh tổ chức (API)">
      {!session || session.role === 'PLATFORM_ADMIN' ? (
        <ForbiddenState
          title="Cần phiên Lender để xem hồ sơ tổ chức"
          description="Đăng ký hoặc chọn tài khoản Owner của một tổ chức tại Phase 01–02."
        />
      ) : loading ? (
        <LoadingState label="Đang tải thông tin tổ chức..." />
      ) : error || !org ? (
        <ErrorState
          description={error ?? 'Không tải được tổ chức.'}
          onRetry={loadOrg}
        />
      ) : (
        <div
          className="ft-card ft-card-pad ft-stack-md"
          style={{ maxWidth: 760 }}
        >
          <div className="ft-row-between">
            <div className="ft-row">
              <Building2
                size={20}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{org.name}</h2>
            </div>
            <OrgStatusBadge status={org.status} />
          </div>

          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Mã tham chiếu: <code>{org.verificationRef}</code>
          </p>

          <form onSubmit={handleSubmit} className="ft-stack-md">
            <FormField label="Tóm tắt năng lực tổ chức mẫu" required>
              {(props) => (
                <textarea
                  {...props}
                  className="ft-textarea"
                  value={summary}
                  disabled={
                    submitting ||
                    session.role !== 'LENDER_OWNER' ||
                    (org.status !== 'DRAFT' && org.status !== 'REJECTED')
                  }
                  onChange={(e) => setSummary(e.target.value)}
                />
              )}
            </FormField>

            <Button
              type="submit"
              loading={submitting}
              disabled={
                session.role !== 'LENDER_OWNER' ||
                (org.status !== 'DRAFT' && org.status !== 'REJECTED')
              }
            >
              <Send size={16} aria-hidden="true" />
              Gửi hồ sơ xác minh (PENDING_VERIFICATION)
            </Button>
          </form>
        </div>
      )}
    </FullDemoShell>
  );
}

export function FullDemoStaffPage() {
  const { session } = useSession();
  const { pushToast } = useToast();

  const [members, setMembers] = useState<StaffMemberView[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'LENDER_MANAGER' | 'LENDER_STAFF'>(
    'LENDER_STAFF',
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [mutating, setMutating] = useState(false);

  const isStaff = session?.role === 'LENDER_STAFF';
  const isOwner = session?.role === 'LENDER_OWNER';

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiClient.lender.listStaff();
    if (!res.ok) {
      setError(res.error.message);
    } else {
      setMembers(res.data.members);
      setInvitations(res.data.invitations);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session && session.role !== 'PLATFORM_ADMIN' && !isStaff) {
      void loadStaff();
    } else {
      setLoading(false);
    }
  }, [session, isStaff, loadStaff]);

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setMutating(true);
    const res = await apiClient.lender.invite(inviteEmail, inviteRole);
    setMutating(false);
    if (!res.ok) {
      setFieldErrors(res.error.fieldErrors ?? {});
      pushToast(res.error.message, 'error');
      return;
    }
    setInviteEmail('');
    pushToast(`Đã gửi lời mời tới ${res.data.email}.`, 'success');
    await loadStaff();
  };

  return (
    <FullDemoShell title="Phase 04: Mời & Quản trị nhân sự (API)">
      {!session || session.role === 'PLATFORM_ADMIN' ? (
        <ForbiddenState
          title="Cần phiên Lender để quản lý nhân sự"
          description="Chọn tài khoản Owner hoặc Manager của tổ chức ACTIVE."
        />
      ) : isStaff ? (
        <ForbiddenState
          title="Staff không có quyền quản trị nhân sự"
          description="Nhân viên (Staff) bị chặn khỏi danh sách và thao tác quản trị nhân sự."
        />
      ) : loading ? (
        <LoadingState label="Đang tải nhân sự từ API..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadStaff} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
            {isOwner && (
              <form
                onSubmit={handleInvite}
                className="ft-card ft-card-pad ft-stack-md"
                noValidate
              >
                <div className="ft-row">
                  <MailPlus
                    size={19}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Mời nhân sự mới (Owner)
                  </h2>
                </div>

                <FormField
                  label="Email nhân sự (@example.invalid)"
                  required
                  error={fieldErrors.email}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="email"
                      className="ft-input"
                      placeholder="linh.staff@example.invalid"
                      value={inviteEmail}
                      disabled={mutating}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField label="Vai trò" error={fieldErrors.role}>
                  {(props) => (
                    <select
                      {...props}
                      className="ft-select"
                      value={inviteRole}
                      disabled={mutating}
                      onChange={(e) =>
                        setInviteRole(
                          e.target.value as 'LENDER_MANAGER' | 'LENDER_STAFF',
                        )
                      }
                    >
                      <option value="LENDER_STAFF">Nhân viên (Staff)</option>
                      <option value="LENDER_MANAGER">Quản lý (Manager)</option>
                    </select>
                  )}
                </FormField>

                <Button type="submit" loading={mutating}>
                  Gửi lời mời
                </Button>
              </form>
            )}

            <section
              className="ft-card ft-card-pad ft-stack-md"
              style={isOwner ? undefined : { gridColumn: '1 / -1' }}
            >
              <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                Lời mời ({invitations.length})
              </h2>
              {invitations.length === 0 ? (
                <EmptyState
                  title="Chưa có lời mời nào"
                  description="Lời mời sẽ hiển thị ở đây sau khi Owner gửi."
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
                  {invitations.map((inv) => (
                    <li
                      key={inv.id}
                      style={{
                        padding: 12,
                        borderRadius: 'var(--ft-radius-sm)',
                        border: '1px solid var(--ft-border)',
                      }}
                      className="ft-row-between"
                    >
                      <div className="ft-stack-sm" style={{ gap: 2 }}>
                        <strong>{inv.email}</strong>
                        <div className="ft-row">
                          <RoleBadge role={inv.role} />
                          <Badge
                            tone={
                              inv.status === 'ACCEPTED' ? 'success' : 'warning'
                            }
                          >
                            {inv.status}
                          </Badge>
                        </div>
                      </div>

                      {inv.status === 'PENDING' && isOwner && (
                        <Button
                          size="sm"
                          disabled={mutating}
                          onClick={async () => {
                            setMutating(true);
                            const res =
                              await apiClient.lender.acceptDemoInvitation(
                                inv.id,
                              );
                            setMutating(false);
                            if (!res.ok) {
                              pushToast(res.error.message, 'error');
                              return;
                            }
                            pushToast(
                              `Đã chấp nhận mô phỏng: ${inv.email}`,
                              'success',
                            );
                            await loadStaff();
                          }}
                        >
                          <Check size={14} aria-hidden="true" />
                          Xác nhận mô phỏng
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row">
              <Users
                size={19}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                Thành viên tổ chức ({members.length})
              </h2>
            </div>

            <div className="ft-table-wrap" tabIndex={0}>
              <table className="ft-table">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    {isOwner && (
                      <th style={{ textAlign: 'right' }}>Thao tác (Owner)</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.userId}>
                      <td>
                        <strong>{m.displayName}</strong>
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--ft-text-muted)',
                          }}
                        >
                          {m.email}
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={m.role} />
                      </td>
                      <td>
                        <Badge
                          tone={m.status === 'ACTIVE' ? 'success' : 'danger'}
                        >
                          {m.status}
                        </Badge>
                      </td>
                      {isOwner && (
                        <td style={{ textAlign: 'right' }}>
                          {m.role !== 'LENDER_OWNER' &&
                            m.status === 'ACTIVE' && (
                              <div
                                className="ft-row"
                                style={{ justifyContent: 'flex-end' }}
                              >
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={mutating}
                                  onClick={async () => {
                                    const nextRole =
                                      m.role === 'LENDER_STAFF'
                                        ? 'LENDER_MANAGER'
                                        : 'LENDER_STAFF';
                                    setMutating(true);
                                    const res =
                                      await apiClient.lender.setMemberRole(
                                        m.userId,
                                        nextRole,
                                      );
                                    setMutating(false);
                                    if (!res.ok) {
                                      pushToast(res.error.message, 'error');
                                      return;
                                    }
                                    pushToast(
                                      `Đã đổi vai trò ${m.displayName} → ${nextRole}`,
                                      'success',
                                    );
                                    await loadStaff();
                                  }}
                                >
                                  Đổi sang{' '}
                                  {m.role === 'LENDER_STAFF'
                                    ? 'Manager'
                                    : 'Staff'}
                                </Button>

                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={mutating}
                                  onClick={async () => {
                                    setMutating(true);
                                    const res =
                                      await apiClient.lender.revokeMember(
                                        m.userId,
                                      );
                                    setMutating(false);
                                    if (!res.ok) {
                                      pushToast(res.error.message, 'error');
                                      return;
                                    }
                                    pushToast(
                                      `Đã thu hồi quyền ${m.displayName} và gỡ phân công.`,
                                      'info',
                                    );
                                    await loadStaff();
                                  }}
                                >
                                  <UserX size={14} aria-hidden="true" />
                                  Thu hồi
                                </Button>
                              </div>
                            )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </FullDemoShell>
  );
}

export function FullDemoPackagesPage() {
  const { session } = useSession();
  const { pushToast } = useToast();

  const [org, setOrg] = useState<Organization | null>(null);
  const [packages, setPackages] = useState<PackageView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState(
    'Gói vay minh họa quy trình đầy đủ.',
  );
  const [rateBps, setRateBps] = useState('1150');
  const [creating, setCreating] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    pkg: PackageView;
    action: PackageAction;
  } | null>(null);

  const isStaff = session?.role === 'LENDER_STAFF';

  const loadPackages = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [orgRes, pkgsRes] = await Promise.all([
      apiClient.lender.getOrganization(),
      apiClient.lender.listPackages(),
    ]);
    if (orgRes.ok) setOrg(orgRes.data);
    if (!pkgsRes.ok) {
      setError(pkgsRes.error.message);
    } else {
      setPackages(pkgsRes.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (session && session.role !== 'PLATFORM_ADMIN' && !isStaff) {
      void loadPackages();
    } else {
      setLoading(false);
    }
  }, [session, isStaff, loadPackages]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const res = await apiClient.lender.createPackage({
      name,
      description,
      terms: {
        minAmountVnd: 5_000_000,
        maxAmountVnd: 100_000_000,
        annualRateBps: Number(rateBps) || 1200,
        minTermMonths: 6,
        maxTermMonths: 36,
        minFhs: 550,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Dữ liệu mô phỏng, không phải cam kết cấp vốn.'],
      },
      expiresAt: null,
    });
    setCreating(false);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    setName('');
    pushToast(`Đã tạo bản nháp gói "${res.data.name}".`, 'success');
    await loadPackages();
  };

  const handleStatusChange = async () => {
    if (!confirmAction) return;
    setCreating(true);
    const res = await apiClient.lender.changePackageStatus(
      confirmAction.pkg.id,
      confirmAction.action,
    );
    setCreating(false);
    setConfirmAction(null);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast(
      `Đã cập nhật "${res.data.name}" → ${res.data.effectiveStatus}`,
      'success',
    );
    await loadPackages();
  };

  return (
    <FullDemoShell title="Phase 05: Tạo & Công bố gói vay (API)">
      {!session || session.role === 'PLATFORM_ADMIN' ? (
        <ForbiddenState
          title="Cần phiên Lender để quản lý gói vay"
          description="Chọn Owner hoặc Manager của tổ chức."
        />
      ) : isStaff ? (
        <ForbiddenState
          title="Staff không có quyền tạo hoặc công bố gói vay"
          description="Chỉ Owner hoặc Manager được quản lý gói vay."
        />
      ) : loading ? (
        <LoadingState label="Đang tải danh mục gói vay..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadPackages} />
      ) : (
        <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
          <form
            onSubmit={handleCreate}
            className="ft-card ft-card-pad ft-stack-md"
          >
            <div className="ft-row-between">
              <div className="ft-row">
                <Package
                  size={19}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Tạo gói vay mới (Nháp)
                </h2>
              </div>
              {org && <OrgStatusBadge status={org.status} />}
            </div>

            <FormField label="Tên gói vay" required>
              {(props) => (
                <input
                  {...props}
                  className="ft-input"
                  placeholder="Vd: An Phát Ưu Đãi"
                  value={name}
                  disabled={creating}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Mô tả">
              {(props) => (
                <textarea
                  {...props}
                  className="ft-textarea"
                  value={description}
                  disabled={creating}
                  onChange={(e) => setDescription(e.target.value)}
                />
              )}
            </FormField>

            <FormField label="Lãi suất năm (bps)">
              {(props) => (
                <input
                  {...props}
                  type="number"
                  className="ft-input tabular-nums"
                  value={rateBps}
                  disabled={creating}
                  onChange={(e) => setRateBps(e.target.value)}
                />
              )}
            </FormField>

            <Button type="submit" loading={creating}>
              Lưu bản nháp gói vay
            </Button>
          </form>

          <section className="ft-card ft-card-pad ft-stack-md">
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Gói vay của {org?.name ?? 'tổ chức'} ({packages.length})
            </h2>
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
              {packages.map((p) => (
                <li
                  key={p.id}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--ft-radius-sm)',
                    border: '1px solid var(--ft-border)',
                  }}
                  className="ft-row-between"
                >
                  <div>
                    <strong>{p.name}</strong>
                    <div
                      className="tabular-nums"
                      style={{
                        fontSize: '0.875rem',
                        color: 'var(--ft-text-secondary)',
                      }}
                    >
                      {formatAnnualRate(p.terms.annualRateBps)} •{' '}
                      {formatCompactVnd(p.terms.minAmountVnd)} –{' '}
                      {formatCompactVnd(p.terms.maxAmountVnd)}
                    </div>
                  </div>
                  <div className="ft-row">
                    <PackageStatusBadge status={p.effectiveStatus} />
                    {p.effectiveStatus === 'DRAFT' && (
                      <Button
                        size="sm"
                        disabled={org?.status !== 'ACTIVE' || creating}
                        title={
                          org?.status !== 'ACTIVE'
                            ? 'Tổ chức chưa ACTIVE'
                            : 'Công bố lên Marketplace'
                        }
                        onClick={() =>
                          setConfirmAction({ pkg: p, action: 'PUBLISH' })
                        }
                      >
                        <Rocket size={14} aria-hidden="true" />
                        Công bố
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {confirmAction && (
        <ConfirmDialog
          open={Boolean(confirmAction)}
          title={`Công bố gói "${confirmAction.pkg.name}"?`}
          description="Gói sẽ hiển thị công khai cho cả Web và ứng dụng iOS."
          confirmLabel="Công bố ngay"
          loading={creating}
          onConfirm={handleStatusChange}
          onCancel={() => setConfirmAction(null)}
        />
      )}
    </FullDemoShell>
  );
}
