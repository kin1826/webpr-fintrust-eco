import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  ClipboardList,
  FileText,
  LogOut,
  Package,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { PortalGuard } from '../../components/PortalGuard';
import {
  Badge,
  OrgStatusBadge,
  RoleBadge,
} from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/format';
import { cleanDisplayText, formatCleanPersonName } from '../../utils/displayText';
import { OrganizationReview } from './OrganizationReview';
import { LenderMembersPanel } from './LenderMembersPanel';
import { LenderPackagesPanel } from './LenderPackagesPanel';
import { AdminApplicationsPanel } from './AdminApplicationsPanel';
import { LenderApplicationsPanel } from './LenderApplicationsPanel';
import { LendingDashboardPanel } from './LendingDashboardPanel';
import { V2InboxPanel } from './V2InboxPanel';
import { AdminControlCenter } from '../admin/control-center/AdminControlCenter';

type LenderSection =
  | 'overview'
  | 'organization'
  | 'packages'
  | 'staff'
  | 'applications'
  | 'activity';

type AdminSection =
  | 'overview'
  | 'organizations'
  | 'review-queue'
  | 'inbox'
  | 'monitoring';

const LENDER_SECTION_META: Record<
  LenderSection,
  {
    breadcrumb: string;
    title: string;
    subtitle: string;
    allowedRoles: Array<'LENDER_OWNER' | 'LENDER_MANAGER' | 'LENDER_STAFF'>;
  }
> = {
  overview: {
    breadcrumb: 'Tổng quan',
    title: 'Không gian Tổ chức cho vay',
    subtitle:
      'Phiên làm việc đã được xác thực theo danh tính và tổ chức hiện hành từ máy chủ.',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF'],
  },
  organization: {
    breadcrumb: 'Tổ chức & Xác minh',
    title: 'Hồ sơ & Trạng thái tổ chức',
    subtitle:
      'Theo dõi trạng thái Bản nháp / Chờ xác minh / Hoạt động của tổ chức cho vay.',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER'],
  },
  staff: {
    breadcrumb: 'Nhân sự',
    title: 'Quản lý nhân sự tổ chức',
    subtitle:
      'Chủ tổ chức mời Quản lý hoặc Nhân viên, điều chỉnh vai trò hoặc thu hồi quyền truy cập trong đúng tổ chức.',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER'],
  },
  packages: {
    breadcrumb: 'Gói vay',
    title: 'Quản lý gói vay & Phiên bản công bố',
    subtitle:
      'Soạn thảo phiên bản gói vay và công bố khi tổ chức đang ở trạng thái hoạt động.',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER'],
  },
  applications: {
    breadcrumb: 'Hồ sơ vay',
    title: 'Danh sách hồ sơ vay',
    subtitle:
      'Xem hồ sơ trong phạm vi tổ chức (Nhân viên chỉ xem các hồ sơ được phân công).',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF'],
  },
  activity: {
    breadcrumb: 'Khoản vay & Thông báo',
    title: 'Khoản vay & Thông báo nội bộ',
    subtitle:
      'Theo dõi thông báo xử lý hồ sơ và danh mục khoản vay thuộc phạm vi tổ chức.',
    allowedRoles: ['LENDER_OWNER', 'LENDER_MANAGER', 'LENDER_STAFF'],
  },
};

const ADMIN_SECTION_META: Record<
  AdminSection,
  { breadcrumb: string; title: string; subtitle: string }
> = {
  overview: {
    breadcrumb: 'Tổng quan',
    title: 'Bảng điều hành Quản trị nền tảng',
    subtitle:
      'Phiên Quản trị FinTrust đang hoạt động với đầy đủ kiểm soát phân quyền nền tảng.',
  },
  organizations: {
    breadcrumb: 'Quản lý tổ chức',
    title: 'Thẩm định & Duyệt tổ chức cho vay',
    subtitle:
      'Kiểm tra tổ chức mới đăng ký từ trạng thái Bản nháp / Chờ xác minh và ghi nhận lý do kiểm toán.',
  },
  'review-queue': {
    breadcrumb: 'Hàng đợi hồ sơ',
    title: 'Hàng đợi thẩm định hồ sơ vay',
    subtitle:
      'Xem trước báo cáo PDF phiên bản hiện hành, xác nhận đã xem và ghi nhận quyết định Duyệt / Từ chối kèm lý do.',
  },
  inbox: {
    breadcrumb: 'Hộp thư thông báo',
    title: 'Thông báo hồ sơ cần thẩm định',
    subtitle:
      'Các sự kiện hồ sơ mới nhất dẫn thẳng về chi tiết hồ sơ để xem báo cáo PDF.',
  },
  monitoring: {
    breadcrumb: 'Giám sát & Nhật ký',
    title: 'Giám sát hệ thống & Nhật ký kiểm toán',
    subtitle:
      'Theo dõi nhật ký sự kiện bảo mật, nhân sự, gói vay và giao dịch theo quyền Quản trị.',
  },
};

export function LenderWorkspacePage({
  section = 'overview',
}: {
  section?: LenderSection;
}) {
  const { session, expiresAt, cachedOrganization } = useSession();
  const meta = LENDER_SECTION_META[section];

  return (
    <PortalGuard
      requiredPortal="lender"
      allowedRoles={meta.allowedRoles}
      breadcrumbs={[
        { label: 'Cổng Tổ chức', to: '/lender' },
        { label: meta.breadcrumb },
      ]}
    >
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <div className="ft-stack-sm" style={{ gap: 4 }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(1.375rem, 2.5vw, 1.75rem)' }}>
              {meta.title}
            </h1>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Active Verified Session Identity */}
        {session && (
          <section
            className="ft-card ft-card-pad ft-stack-md"
            aria-label="Thông tin phiên đăng nhập hiện tại"
          >
            <div className="ft-row-between">
              <div className="ft-row" style={{ gap: 8 }}>
                <UserCheck
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Danh tính phiên hiện hành
                </h2>
              </div>
              <div className="ft-row" style={{ gap: 8 }}>
                <RoleBadge role={session.role} />
                <Badge tone={session.emailVerified ? 'success' : 'neutral'}>
                  {session.emailVerified
                    ? 'Email đã xác minh'
                    : 'Chưa bật OTP xác minh email'}
                </Badge>
              </div>
            </div>

            <div className="ft-grid ft-grid-3">
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Họ và tên hiển thị
                </div>
                <strong>{formatCleanPersonName(session.displayName)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Mã người dùng
                </div>
                <code>{session.userId}</code>
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Mã tổ chức trong phiên
                </div>
                <code>{session.organizationId ?? '—'}</code>
              </div>
            </div>

            {expiresAt && (
              <div
                style={{
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Phiên hiện hành hết hạn lúc:{' '}
                <strong>{formatDateTime(expiresAt)}</strong>
              </div>
            )}
          </section>
        )}

        {/* Newly registered DRAFT organization card (cached per active userId only) */}
        {cachedOrganization && (
          <section
            className="ft-card ft-card-pad ft-stack-sm"
            style={{ borderColor: 'var(--ft-border-strong)' }}
            aria-label="Tổ chức của bạn"
          >
            <div className="ft-row-between">
              <div className="ft-row" style={{ gap: 8 }}>
                <Building2
                  size={18}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <strong>{cleanDisplayText(cachedOrganization.name) || cachedOrganization.name}</strong>
              </div>
              <OrgStatusBadge status={cachedOrganization.status} />
            </div>
            <p
              style={{
                margin: 0,
                fontSize: '0.875rem',
                color: 'var(--ft-text-secondary)',
              }}
            >
              Khi tổ chức ở trạng thái Bản nháp hoặc Chờ xác minh, các thao tác
              mở rộng như mời nhân sự và công bố gói vay sẽ kích hoạt ngay sau
              khi Quản trị FinTrust xác minh.
            </p>
          </section>
        )}

        {/* Role Scope Overview */}
        <section className="ft-stack-md">
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
            Phạm vi quyền theo vai trò hiện tại
          </h2>
          <div className="ft-grid ft-grid-3">
            {session?.role !== 'LENDER_STAFF' ? (
              <>
                <Link
                  to="/lender/organization"
                  className="ft-card ft-card-pad ft-stack-sm"
                >
                  <div className="ft-row">
                    <Building2 size={18} color="var(--ft-primary)" aria-hidden="true" />
                    <strong>Tổ chức &amp; Xác minh</strong>
                  </div>
                  <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                    Theo dõi trạng thái tổ chức và hồ sơ xác minh doanh nghiệp.
                  </span>
                </Link>
                <Link
                  to="/lender/staff"
                  className="ft-card ft-card-pad ft-stack-sm"
                >
                  <div className="ft-row">
                    <Users size={18} color="var(--ft-primary)" aria-hidden="true" />
                    <strong>Nhân sự tổ chức</strong>
                  </div>
                  <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                    {session?.role === 'LENDER_OWNER'
                      ? 'Owner mời Quản lý/Nhân viên, đổi vai trò và thu hồi quyền.'
                      : 'Manager xem danh sách thành viên trong cùng tổ chức.'}
                  </span>
                </Link>
                <Link
                  to="/lender/packages"
                  className="ft-card ft-card-pad ft-stack-sm"
                >
                  <div className="ft-row">
                    <Package size={18} color="var(--ft-primary)" aria-hidden="true" />
                    <strong>Gói vay</strong>
                  </div>
                  <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                    Tạo phiên bản gói vay mới và công bố ra thị trường công khai.
                  </span>
                </Link>
              </>
            ) : (
              <div className="ft-card ft-card-pad ft-stack-sm">
                <div className="ft-row">
                  <ShieldCheck size={18} color="var(--ft-warning-text)" aria-hidden="true" />
                  <strong>Giới hạn quyền Nhân viên</strong>
                </div>
                <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                  Tài khoản Staff chỉ xem các hồ sơ được phân công; không có quyền
                  truy cập trang quản trị nhân sự, tổ chức hay công bố gói.
                </span>
              </div>
            )}

            <Link
              to="/lender/applications"
              className="ft-card ft-card-pad ft-stack-sm"
            >
              <div className="ft-row">
                <FileText size={18} color="var(--ft-primary)" aria-hidden="true" />
                <strong>Hồ sơ vay</strong>
              </div>
              <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                Tiếp nhận báo cáo phân tích và theo dõi tiến trình thẩm định.
              </span>
            </Link>

            <Link
              to="/lender/activity"
              className="ft-card ft-card-pad ft-stack-sm"
            >
              <div className="ft-row">
                <Activity size={18} color="var(--ft-primary)" aria-hidden="true" />
                <strong>Khoản vay &amp; Thông báo</strong>
              </div>
              <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
                Hộp thư thông báo công việc và lịch sử khoản vay của tổ chức.
              </span>
            </Link>
          </div>
        </section>

        {/* Active Phase 04 & Phase 06 Section Panels */}
        {section === 'organization' && <OrganizationReview scope="lender" />}
        {section === 'staff' && <LenderMembersPanel />}
        {section === 'packages' && <LenderPackagesPanel />}
        {section === 'applications' && <LenderApplicationsPanel />}
        {section === 'activity' && (
          <>
            <LendingDashboardPanel scope="lender" />
            <V2InboxPanel scope="lender" />
          </>
        )}
        {section === 'overview' && session?.role !== 'LENDER_STAFF' && (
          <>
            <LendingDashboardPanel scope="lender" />
            <OrganizationReview scope="lender" />
          </>
        )}
      </div>
    </PortalGuard>
  );
}

export function AdminWorkspacePage({
  section = 'overview',
}: {
  section?: AdminSection;
}) {
  const { session, expiresAt } = useSession();
  const meta = ADMIN_SECTION_META[section];

  if (section === 'overview') {
    return (
      <PortalGuard
        requiredPortal="admin"
        useCustomShell
        breadcrumbs={[
          { label: 'Quản trị FinTrust', to: '/admin' },
          { label: meta.breadcrumb },
        ]}
      >
        <AdminControlCenter />
      </PortalGuard>
    );
  }

  return (
    <PortalGuard
      requiredPortal="admin"
      breadcrumbs={[
        { label: 'Quản trị FinTrust', to: '/admin' },
        { label: meta.breadcrumb },
      ]}
    >
      <div className="ft-stack-lg">
        <div className="ft-row-between">
          <div className="ft-stack-sm" style={{ gap: 4 }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(1.375rem, 2.5vw, 1.75rem)' }}>
              {meta.title}
            </h1>
            <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
              {meta.subtitle}
            </p>
          </div>
        </div>

        {session && (
          <section
            className="ft-card ft-card-pad ft-stack-md"
            aria-label="Phiên Quản trị hiện tại"
          >
            <div className="ft-row-between">
              <div className="ft-row" style={{ gap: 8 }}>
                <ShieldCheck
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <h2 style={{ margin: 0, fontSize: '1.125rem' }}>
                  Thông tin tài khoản Quản trị
                </h2>
              </div>
              <div className="ft-row" style={{ gap: 8 }}>
                <RoleBadge role={session.role} />
                <Badge tone={session.emailVerified ? 'success' : 'neutral'}>
                  {session.emailVerified
                    ? 'Email đã xác minh'
                    : 'Chưa bật OTP xác minh email'}
                </Badge>
              </div>
            </div>

            <div className="ft-grid ft-grid-3">
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Tên hiển thị
                </div>
                <strong>{formatCleanPersonName(session.displayName)}</strong>
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Mã người dùng
                </div>
                <code>{session.userId}</code>
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Phạm vi tổ chức
                </div>
                <span>Toàn nền tảng FinTrust</span>
              </div>
            </div>

            {expiresAt && (
              <div
                style={{
                  fontSize: '0.8125rem',
                  color: 'var(--ft-text-secondary)',
                }}
              >
                Phiên hết hạn lúc: <strong>{formatDateTime(expiresAt)}</strong>
              </div>
            )}
          </section>
        )}

        <div className="ft-grid ft-grid-2">
          <Link
            to="/admin/review-queue"
            className="ft-card ft-card-pad ft-stack-sm"
          >
            <div className="ft-row">
              <FileText size={18} color="var(--ft-primary)" aria-hidden="true" />
              <strong>Hàng đợi thẩm định hồ sơ</strong>
            </div>
            <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Mở báo cáo PDF, xác nhận đã xem và quyết định Duyệt / Từ chối kèm lý do.
            </span>
          </Link>

          <Link
            to="/admin/inbox"
            className="ft-card ft-card-pad ft-stack-sm"
          >
            <div className="ft-row">
              <Activity size={18} color="var(--ft-primary)" aria-hidden="true" />
              <strong>Hộp thư thông báo Admin</strong>
            </div>
            <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Theo dõi hồ sơ mới đến và mở thẳng màn chi tiết hồ sơ tương ứng.
            </span>
          </Link>

          <Link
            to="/admin/organizations"
            className="ft-card ft-card-pad ft-stack-sm"
          >
            <div className="ft-row">
              <Building2 size={18} color="var(--ft-primary)" aria-hidden="true" />
              <strong>Quản lý &amp; Duyệt tổ chức</strong>
            </div>
            <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Thẩm định, phê duyệt, từ chối hoặc tạm khóa tổ chức cho vay kèm lý do.
            </span>
          </Link>

          <Link
            to="/admin/monitoring"
            className="ft-card ft-card-pad ft-stack-sm"
          >
            <div className="ft-row">
              <ClipboardList size={18} color="var(--ft-primary)" aria-hidden="true" />
              <strong>Giám sát &amp; Nhật ký hệ thống</strong>
            </div>
            <span style={{ fontSize: '0.875rem', color: 'var(--ft-text-secondary)' }}>
              Xem nhật ký kiểm toán hành động quản trị và luồng xét duyệt nền tảng.
            </span>
          </Link>
        </div>

        {section === 'organizations' && <OrganizationReview scope="admin" />}
        {section === 'review-queue' && <AdminApplicationsPanel />}
        {section === 'inbox' && <V2InboxPanel scope="admin" />}

        {section === 'monitoring' && (
          <LendingDashboardPanel scope="admin" />
        )}
      </div>
    </PortalGuard>
  );
}

export function BorrowerAccountPage() {
  const { session, expiresAt, signOut } = useSession();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    pushToast('Đã đăng xuất tài khoản Người vay.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <PortalGuard
      requiredPortal="borrower"
      breadcrumbs={[{ label: 'Tài khoản Người vay' }]}
    >
      <div className="ft-stack-lg" style={{ maxWidth: 680 }}>
        <div className="ft-stack-sm" style={{ gap: 4 }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(1.375rem, 2.5vw, 1.75rem)' }}>
            Tài khoản Người vay (Ứng dụng iOS)
          </h1>
          <p style={{ margin: 0, color: 'var(--ft-text-secondary)' }}>
            Bạn đang đăng nhập bằng tài khoản Người vay. Khu vực Tổ chức cho vay
            và Quản trị FinTrust trên Web bị khóa đối với vai trò này.
          </p>
        </div>

        {session && (
          <section className="ft-card ft-card-pad ft-stack-md">
            <div className="ft-row-between">
              <div className="ft-row" style={{ gap: 8 }}>
                <Smartphone
                  size={20}
                  color="var(--ft-primary)"
                  aria-hidden="true"
                />
                <strong>{formatCleanPersonName(session.displayName)}</strong>
              </div>
              <RoleBadge role={session.role} />
            </div>

            <div className="ft-grid ft-grid-2">
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Mã người dùng
                </div>
                <code>{session.userId}</code>
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                  Trạng thái xác minh email
                </div>
                <span>
                  {session.emailVerified
                    ? 'Đã xác minh'
                    : 'Chưa xác minh OTP'}
                </span>
              </div>
            </div>

            {expiresAt && (
              <div style={{ fontSize: '0.8125rem', color: 'var(--ft-text-muted)' }}>
                Phiên hết hạn lúc: {formatDateTime(expiresAt)}
              </div>
            )}

            <div className="ft-row" style={{ paddingTop: 4 }}>
              <Link to="/app-guide" className="ft-btn ft-btn-primary ft-btn-sm">
                <Smartphone size={16} aria-hidden="true" />
                Mở hướng dẫn ứng dụng iOS
              </Link>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut size={16} aria-hidden="true" />
                Đăng xuất
              </Button>
            </div>
          </section>
        )}
      </div>
    </PortalGuard>
  );
}
