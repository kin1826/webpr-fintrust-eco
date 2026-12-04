import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, MailPlus, RotateCcw, UserCheck, UserX, Users } from 'lucide-react';
import { PortalGuard } from '../../components/PortalGuard';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import type {
  Organization,
  OrganizationInvitation,
  StaffMemberView,
} from '../../types/contracts';
import { formatDateTime } from '../../utils/format';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormField } from '../../components/FormField';
import {
  Badge,
  DemoDataBadge,
  OrgStatusBadge,
  RoleBadge,
} from '../../components/StatusBadge';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from '../../components/StateBlocks';

export function LenderStaffPage() {
  const { session } = useSession();
  const { pushToast } = useToast();

  const [org, setOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<StaffMemberView[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'LENDER_MANAGER' | 'LENDER_STAFF'>(
    'LENDER_STAFF',
  );
  const [inviteFieldErrors, setInviteFieldErrors] = useState<
    Record<string, string>
  >({});
  const [submittingInvite, setSubmittingInvite] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<
    | {
        kind: 'role';
        member: StaffMemberView;
        nextRole: 'LENDER_MANAGER' | 'LENDER_STAFF';
      }
    | { kind: 'revoke'; member: StaffMemberView }
    | null
  >(null);
  const [mutating, setMutating] = useState(false);

  const isStaff = session?.role === 'LENDER_STAFF';
  const isOwner = session?.role === 'LENDER_OWNER';

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [orgRes, staffRes] = await Promise.all([
      apiClient.lender.getOrganization(),
      apiClient.lender.listStaff(),
    ]);

    if (orgRes.ok) {
      setOrg(orgRes.data);
    }
    if (!staffRes.ok) {
      setError(staffRes.error.message);
      setLoading(false);
      return;
    }

    setMembers(staffRes.data.members);
    setInvitations(staffRes.data.invitations);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!isStaff) {
      void loadStaff();
    } else {
      setLoading(false);
    }
  }, [isStaff, loadStaff]);

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setInviteFieldErrors({});
    setSubmittingInvite(true);
    const res = await apiClient.lender.invite(inviteEmail, inviteRole);
    setSubmittingInvite(false);

    if (!res.ok) {
      setInviteFieldErrors(res.error.fieldErrors ?? {});
      pushToast(res.error.message, 'error');
      return;
    }

    setInviteEmail('');
    pushToast(`Đã gửi lời mời tới ${res.data.email}.`, 'success');
    await loadStaff();
  };

  const handleAcceptDemo = async (invitationId: string) => {
    setMutating(true);
    const res = await apiClient.lender.acceptDemoInvitation(invitationId);
    setMutating(false);
    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }
    pushToast('Đã chấp nhận lời mời mô phỏng và kích hoạt thành viên.', 'success');
    await loadStaff();
  };

  const handleConfirmMutation = async () => {
    if (!pendingConfirm) return;
    setMutating(true);
    const res =
      pendingConfirm.kind === 'role'
        ? await apiClient.lender.setMemberRole(
            pendingConfirm.member.userId,
            pendingConfirm.nextRole,
          )
        : await apiClient.lender.revokeMember(pendingConfirm.member.userId);
    setMutating(false);
    setPendingConfirm(null);

    if (!res.ok) {
      pushToast(res.error.message, 'error');
      return;
    }

    pushToast(
      pendingConfirm.kind === 'role'
        ? 'Đã cập nhật vai trò thành viên.'
        : 'Đã thu hồi quyền thành viên và hủy các phiên liên quan.',
      'success',
    );
    await loadStaff();
  };

  return (
    <PortalGuard
      requiredPortal="lender"
      breadcrumbs={[
        { label: 'Lender Portal', to: '/lender' },
        { label: 'Quản trị nhân sự' },
      ]}
    >
      {isStaff ? (
        <ForbiddenState
          title="Nhân viên (Staff) không có quyền quản trị nhân sự"
          description="Vai trò Staff không được đọc danh bạ thành viên hay mời, đổi vai trò, thu hồi nhân sự."
          action={
            <Link
              to="/lender/applications"
              className="ft-btn ft-btn-primary ft-btn-sm"
            >
              Về danh sách hồ sơ được giao
            </Link>
          }
        />
      ) : loading ? (
        <LoadingState label="Đang tải danh sách nhân sự từ API..." />
      ) : error ? (
        <ErrorState description={error} onRetry={loadStaff} />
      ) : (
        <div className="ft-stack-lg">
          <div className="ft-row-between">
            <div className="ft-stack-sm" style={{ gap: 4 }}>
              <div className="ft-row">
                <Users
                  size={22}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
                  Quản trị nhân sự {org ? `— ${org.name}` : ''}
                </h1>
                {org && <OrgStatusBadge status={org.status} />}
                <DemoDataBadge />
              </div>
              <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
                Owner mời tài khoản <code>*@example.invalid</code>, xác nhận giả
                lập, đổi vai trò Manager/Staff và thu hồi quyền qua API.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={loadStaff}>
              <RotateCcw size={15} aria-hidden="true" />
              Làm mới
            </Button>
          </div>

          {!isOwner && (
            <div className="ft-alert ft-alert-info" role="status">
              <span>
                Vai trò <strong>Manager</strong> chỉ có quyền xem danh sách
                thành viên và lời mời. Chỉ <strong>Owner</strong> mới được mời,
                chấp nhận mô phỏng, đổi vai trò hoặc thu hồi quyền.
              </span>
            </div>
          )}

          <div className="ft-grid ft-grid-2" style={{ alignItems: 'start' }}>
            {isOwner && (
              <form
                onSubmit={handleInviteSubmit}
                className="ft-card ft-card-pad ft-stack-md"
                noValidate
              >
                <div className="ft-row">
                  <MailPlus
                    size={18}
                    color="var(--ft-primary)"
                    aria-hidden="true"
                  />
                  <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                    Mời nhân sự mẫu
                  </h2>
                </div>

                <FormField
                  label="Email tài khoản demo"
                  required
                  helpText="Chỉ nhận địa chỉ @example.invalid."
                  error={inviteFieldErrors.email}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="email"
                      className="ft-input"
                      placeholder="linh.staff@example.invalid"
                      value={inviteEmail}
                      disabled={submittingInvite}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  label="Vai trò cấp cho thành viên"
                  error={inviteFieldErrors.role}
                >
                  {(props) => (
                    <select
                      {...props}
                      className="ft-select"
                      value={inviteRole}
                      disabled={submittingInvite}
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

                <div>
                  <Button type="submit" loading={submittingInvite}>
                    <MailPlus size={16} aria-hidden="true" />
                    Gửi lời mời
                  </Button>
                </div>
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
                  description="Lời mời mới gửi sẽ xuất hiện tại đây ở trạng thái PENDING."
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
                        backgroundColor: 'var(--ft-bg)',
                      }}
                      className="ft-row-between"
                    >
                      <div className="ft-stack-sm" style={{ gap: 4 }}>
                        <strong>{inv.email}</strong>
                        <div className="ft-row">
                          <RoleBadge role={inv.role} />
                          <Badge
                            tone={
                              inv.status === 'ACCEPTED'
                                ? 'success'
                                : inv.status === 'REVOKED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {inv.status}
                          </Badge>
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--ft-text-muted)',
                            }}
                          >
                            {formatDateTime(inv.createdAt)}
                          </span>
                        </div>
                      </div>

                      {isOwner && inv.status === 'PENDING' && (
                        <Button
                          size="sm"
                          disabled={mutating}
                          onClick={() => handleAcceptDemo(inv.id)}
                        >
                          <Check size={14} aria-hidden="true" />
                          Chấp nhận mô phỏng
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
              <UserCheck
                size={18}
                color="var(--ft-primary)"
                aria-hidden="true"
              />
              <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                Thành viên tổ chức ({members.length})
              </h2>
            </div>

            {members.length === 0 ? (
              <EmptyState
                title="Chưa có thành viên nào"
                description="Danh sách thành viên tổ chức đang trống."
              />
            ) : (
              <div className="ft-table-wrap" tabIndex={0}>
                <table className="ft-table">
                  <thead>
                    <tr>
                      <th>Thành viên</th>
                      <th>Vai trò</th>
                      <th>Trạng thái</th>
                      {isOwner && (
                        <th style={{ textAlign: 'right' }}>Thao tác</th>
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
                            {m.status === 'ACTIVE'
                              ? 'Đang hoạt động'
                              : 'Đã thu hồi'}
                          </Badge>
                        </td>
                        {isOwner && (
                          <td style={{ textAlign: 'right' }}>
                            {m.role !== 'LENDER_OWNER' &&
                            m.status === 'ACTIVE' ? (
                              <div
                                className="ft-row"
                                style={{ justifyContent: 'flex-end' }}
                              >
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={mutating}
                                  onClick={() =>
                                    setPendingConfirm({
                                      kind: 'role',
                                      member: m,
                                      nextRole:
                                        m.role === 'LENDER_STAFF'
                                          ? 'LENDER_MANAGER'
                                          : 'LENDER_STAFF',
                                    })
                                  }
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
                                  onClick={() =>
                                    setPendingConfirm({
                                      kind: 'revoke',
                                      member: m,
                                    })
                                  }
                                >
                                  <UserX size={14} aria-hidden="true" />
                                  Thu hồi
                                </Button>
                              </div>
                            ) : (
                              <span
                                style={{
                                  fontSize: '0.8125rem',
                                  color: 'var(--ft-text-muted)',
                                }}
                              >
                                {m.role === 'LENDER_OWNER'
                                  ? 'Quyền Owner được bảo vệ'
                                  : 'Đã thu hồi'}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {pendingConfirm && (
        <ConfirmDialog
          open={Boolean(pendingConfirm)}
          title={
            pendingConfirm.kind === 'role'
              ? `Đổi vai trò của ${pendingConfirm.member.displayName}?`
              : `Thu hồi quyền của ${pendingConfirm.member.displayName}?`
          }
          description={
            pendingConfirm.kind === 'role'
              ? `Chuyển sang ${pendingConfirm.nextRole}. Nếu chuyển từ Staff sang Manager, các phân công hồ sơ hiện tại của nhân sự này sẽ được gỡ tự động.`
              : 'Thành viên sẽ bị chuyển sang REVOKED, các phiên đăng nhập bị vô hiệu hóa và phân công hồ sơ (nếu là Staff) sẽ được gỡ.'
          }
          confirmLabel={
            pendingConfirm.kind === 'role' ? 'Đổi vai trò' : 'Thu hồi quyền'
          }
          confirmVariant={pendingConfirm.kind === 'role' ? 'primary' : 'danger'}
          loading={mutating}
          onConfirm={handleConfirmMutation}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
    </PortalGuard>
  );
}
