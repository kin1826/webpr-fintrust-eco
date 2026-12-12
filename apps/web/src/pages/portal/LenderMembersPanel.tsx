import { useBackgroundRefresh, usePageScroll, usePageSnapshot } from '../../hooks/usePageSnapshot';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShieldAlert, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Badge, RoleBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import {
  V2_GMAIL_REGEX,
  normalizeGmail,
} from '../../services/v2AuthValidation';
import { v2Phase04Client } from '../../services/v2Phase04Client';
import type {
  V2InvitationCreated,
  V2Membership,
} from '../../types/v2Phase04';
import { formatDateTime } from '../../utils/format';

const MEMBERSHIP_STATUS_LABEL: Record<
  V2Membership['status'],
  { label: string; tone: 'success' | 'warning' | 'danger' }
> = {
  ACTIVE: { label: 'Đang hoạt động', tone: 'success' },
  SUSPENDED: { label: 'Tạm khóa', tone: 'warning' },
  REVOKED: { label: 'Đã thu hồi', tone: 'danger' },
};

export function LenderMembersPanel() {
  const { session } = useSession();
  const { pushToast } = useToast();
  const isOwner = session?.role === 'LENDER_OWNER';

  const [cached, setMembers] = usePageSnapshot<V2Membership[] | null>('lender-members', null);
  const members = cached ?? [];
  usePageScroll('lender-members', cached !== null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Invite form state (Owner only)
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'LENDER_MANAGER' | 'LENDER_STAFF'>(
    'LENDER_STAFF',
  );
  const [inviteError, setInviteError] = useState('');
  const [inviting, setInviting] = useState(false);
  const [lastInvitation, setLastInvitation] = useState<{
    email: string;
    role: 'LENDER_MANAGER' | 'LENDER_STAFF';
    created: V2InvitationCreated;
  } | null>(null);
  const inviteIdemRef = useRef<{ fingerprint: string; key: string } | null>(
    null,
  );

  // Member mutation state
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const refresh = useCallback(async () => {
    const result = await v2Phase04Client.lender.listMembers();
    if (result.ok) {
      setMembers(result.data);
      setError('');
    } else {
      if (['UNAUTHENTICATED', 'FORBIDDEN'].includes(result.error.code)) setMembers(null);
      setError(result.error.message);
    }
    setLoading(false);
  }, [setMembers]);
  const refreshOnChange = useCallback(() => refresh(), [refresh, reloadTick]);
  useBackgroundRefresh(refreshOnChange);

  const reload = () => {
    setLoading(true);
    setError('');
    setReloadTick((v) => v + 1);
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setInviteError('');
    const normalized = normalizeGmail(inviteEmail);
    if (!V2_GMAIL_REGEX.test(normalized)) {
      setInviteError('Vui lòng nhập địa chỉ Gmail hợp lệ (@gmail.com).');
      return;
    }

    const fingerprint = `${normalized}:${inviteRole}`;
    if (inviteIdemRef.current?.fingerprint !== fingerprint) {
      inviteIdemRef.current = {
        fingerprint,
        key:
          globalThis.crypto?.randomUUID?.() ??
          `invite-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      };
    }

    setInviting(true);
    const result = await v2Phase04Client.lender.inviteMember(
      { email: normalized, role: inviteRole },
      inviteIdemRef.current.key,
    );
    setInviting(false);

    if (!result.ok) {
      setInviteError(result.error.message);
      return;
    }

    inviteIdemRef.current = null;
    setLastInvitation({
      email: normalized,
      role: inviteRole,
      created: result.data,
    });
    setInviteEmail('');
    pushToast('Đã tạo lời mời thành viên tổ chức.', 'success');
  };

  const handleRoleToggle = async (member: V2Membership) => {
    if (!isOwner || member.role === 'LENDER_OWNER') return;
    const nextRole =
      member.role === 'LENDER_MANAGER' ? 'LENDER_STAFF' : 'LENDER_MANAGER';
    setBusyMemberId(member.id);
    setActionError('');
    const result = await v2Phase04Client.lender.updateMember(member.id, {
      role: nextRole,
    });
    setBusyMemberId(null);
    if (!result.ok) {
      setActionError(result.error.message);
      return;
    }
    setMembers((prev) =>
      (prev ?? []).map((m) => (m.id === member.id ? { ...m, ...result.data } : m)),
    );
    pushToast('Đã cập nhật vai trò thành viên.', 'success');
  };

  const handleRevoke = async (member: V2Membership) => {
    if (!isOwner || member.role === 'LENDER_OWNER') return;
    setBusyMemberId(member.id);
    setActionError('');
    const result = await v2Phase04Client.lender.updateMember(member.id, {
      status: 'REVOKED',
    });
    setBusyMemberId(null);
    setConfirmRevokeId(null);
    if (!result.ok) {
      setActionError(result.error.message);
      return;
    }
    setMembers((prev) =>
      (prev ?? []).map((m) => (m.id === member.id ? { ...m, ...result.data } : m)),
    );
    pushToast('Đã thu hồi quyền truy cập của thành viên.', 'info');
  };

  const acceptLink = lastInvitation?.created.invitationToken
    ? `/invitations/accept?token=${encodeURIComponent(
        lastInvitation.created.invitationToken,
      )}&email=${encodeURIComponent(lastInvitation.email)}`
    : `/invitations/accept?email=${encodeURIComponent(
        lastInvitation?.email ?? '',
      )}`;

  return (
    <div className="ft-stack-lg">
      {isOwner ? (
        <section
          className="ft-card ft-card-pad ft-stack-md"
          aria-label="Mời nhân sự mới vào tổ chức"
        >
          <div className="ft-row" style={{ gap: 8 }}>
            <UserPlus size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Mời Quản lý / Nhân viên tổ chức
            </h2>
          </div>
          <p
            style={{
              margin: 0,
              fontSize: '0.875rem',
              color: 'var(--ft-text-secondary)',
            }}
          >
            Chỉ Chủ tổ chức (<code>LENDER_OWNER</code>) của tổ chức đã được duyệt
            (<code>ACTIVE</code>) mới có thể tạo lời mời. Người được mời sẽ hoàn
            tất kích hoạt tại trang Nhận lời mời.
          </p>

          <form onSubmit={handleInvite} className="ft-stack-md" noValidate>
            <div className="ft-grid ft-grid-2">
              <FormField label="Email Gmail người được mời" required>
                {(props) => (
                  <input
                    {...props}
                    type="email"
                    className="ft-input"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="nhanvien@gmail.com"
                    autoComplete="off"
                  />
                )}
              </FormField>

              <FormField label="Vai trò được cấp" required>
                {(props) => (
                  <select
                    {...props}
                    className="ft-select"
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(
                        e.target.value as 'LENDER_MANAGER' | 'LENDER_STAFF',
                      )
                    }
                  >
                    <option value="LENDER_STAFF">Chuyên viên</option>
                    <option value="LENDER_MANAGER">Quản lý tổ chức</option>
                  </select>
                )}
              </FormField>
            </div>

            {inviteError && (
              <div className="ft-alert ft-alert-danger" role="alert">
                {inviteError}
              </div>
            )}

            <div className="ft-row">
              <Button type="submit" disabled={inviting}>
                <UserPlus size={16} aria-hidden="true" />
                {inviting ? 'Đang gửi lời mời...' : 'Tạo lời mời thành viên'}
              </Button>
            </div>
          </form>

          {lastInvitation && (
            <div
              className="ft-alert ft-alert-success"
              role="status"
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}
            >
              <strong>
                Đã tạo lời mời cho {lastInvitation.email} (
                <code>{lastInvitation.role}</code>)
              </strong>
              <div style={{ fontSize: '0.875rem' }}>
                Mã lời mời: <code>{lastInvitation.created.id}</code> · Hết hạn:{' '}
                <strong>{formatDateTime(lastInvitation.created.expiresAt)}</strong>
              </div>
              {lastInvitation.created.invitationToken && (
                <div style={{ fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
                  Mã kích hoạt (token):{' '}
                  <code>{lastInvitation.created.invitationToken}</code>
                </div>
              )}
              <Link to={acceptLink} className="ft-btn ft-btn-outline ft-btn-sm">
                Mở trang Nhận lời mời
              </Link>
            </div>
          )}
        </section>
      ) : (
        <div className="ft-alert ft-alert-info" role="note">
          <ShieldAlert size={18} aria-hidden="true" />
          <span>
            Bạn đang xem danh sách nhân sự ở chế độ chỉ đọc theo vai trò{' '}
            <code>LENDER_MANAGER</code>. Chỉ Chủ tổ chức (<code>LENDER_OWNER</code>
            ) mới có quyền mời thành viên, đổi vai trò hoặc thu hồi quyền.
          </span>
        </div>
      )}

      <section
        className="ft-card ft-card-pad ft-stack-md"
        aria-label="Danh sách thành viên tổ chức"
      >
        <div className="ft-row-between">
          <div className="ft-row" style={{ gap: 8 }}>
            <Users size={18} color="var(--ft-primary)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
              Thành viên hiện có ({members.length})
            </h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Làm mới
          </Button>
        </div>

        {actionError && (
          <div className="ft-alert ft-alert-danger" role="alert">
            {actionError}
          </div>
        )}

        {error && cached && <p role="status">Chưa đồng bộ: {error}</p>}
      {loading && !cached ? (
          <p role="status" style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Đang tải danh sách nhân sự...
          </p>
        ) : error && !cached ? (
          <div className="ft-alert ft-alert-danger" role="alert">
            <span>{error}</span>
          </div>
        ) : members.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Chưa có thành viên nào trong tổ chức này.
          </p>
        ) : (
          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead>
                <tr>
                  <th>Thành viên</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Mã thành viên</th>
                  {isOwner && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {members.map((member) => {
                  const statusMeta = MEMBERSHIP_STATUS_LABEL[member.status];
                  const canEdit =
                    isOwner &&
                    member.role !== 'LENDER_OWNER' &&
                    member.status === 'ACTIVE' &&
                    member.userId !== session?.userId;
                  const busy = busyMemberId === member.id;

                  return (
                    <tr key={member.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {member.displayName ?? member.userId}
                        </div>
                        {member.email && (
                          <div
                            style={{
                              fontSize: '0.8125rem',
                              color: 'var(--ft-text-secondary)',
                            }}
                          >
                            {member.email}
                          </div>
                        )}
                      </td>
                      <td>
                        <RoleBadge role={member.role} />
                      </td>
                      <td>
                        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      </td>
                      <td>
                        <code>{member.id}</code>
                      </td>
                      {isOwner && (
                        <td>
                          {canEdit ? (
                            <div className="ft-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleRoleToggle(member)}
                              >
                                {member.role === 'LENDER_MANAGER'
                                  ? 'Chuyển thành Nhân viên'
                                  : 'Chuyển thành Quản lý'}
                              </Button>
                              {confirmRevokeId === member.id ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    disabled={busy}
                                    onClick={() => void handleRevoke(member)}
                                  >
                                    Xác nhận thu hồi
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy}
                                    onClick={() => setConfirmRevokeId(null)}
                                  >
                                    Hủy
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  onClick={() => setConfirmRevokeId(member.id)}
                                >
                                  Thu hồi quyền
                                </Button>
                              )}
                            </div>
                          ) : (
                            <span
                              style={{
                                fontSize: '0.8125rem',
                                color: 'var(--ft-text-muted)',
                              }}
                            >
                              {member.role === 'LENDER_OWNER'
                                ? 'Chủ tổ chức'
                                : 'Không khả dụng'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
