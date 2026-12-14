import { Link, useNavigate } from 'react-router-dom';
import {
  LogOut,
  Smartphone,
} from 'lucide-react';
import { Button } from '../../components/Button';
import { PortalGuard } from '../../components/PortalGuard';
import { RoleBadge } from '../../components/StatusBadge';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime } from '../../utils/format';
import { formatCleanPersonName } from '../../utils/displayText';
import { OrganizationReview } from './OrganizationReview';
import { LenderMembersPanel } from './LenderMembersPanel';
import { LenderPackagesPanel } from './LenderPackagesPanel';
import { AdminApplicationsPanel } from './AdminApplicationsPanel';
import { LenderApplicationsPanel } from './LenderApplicationsPanel';
import { V2InboxPanel } from './V2InboxPanel';
import { AdminControlCenter } from '../admin/control-center/AdminControlCenter';
import { AdminControlShell } from '../admin/control-center/AdminControlShell';
import { AdminMonitoringView } from '../admin/control-center/AdminMonitoringView';
import { AdminLookupPage } from '../admin/lookup/AdminLookupPage';
import { LenderControlShell } from '../lender/control-center/LenderControlShell';
import { LenderOverviewPanel } from '../lender/control-center/LenderOverviewPanel';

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
  | 'lookups'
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
    breadcrumb: 'Hồ sơ & Thẩm định',
    title: 'Hồ sơ & Thẩm định',
    subtitle: 'Theo dõi hồ sơ đã nộp, kết quả đánh giá và các bước xử lý.',
  },
  lookups: {
    breadcrumb: 'Tra cứu & Xác minh',
    title: 'Tra cứu & Xác minh',
    subtitle: 'Theo dõi yêu cầu, quyền chia sẻ và dữ liệu bổ sung từ ngân hàng.',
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
  const meta = LENDER_SECTION_META[section];

  return (
    <PortalGuard
      requiredPortal="lender"
      useCustomShell
      allowedRoles={meta.allowedRoles}
      breadcrumbs={[
        { label: 'Cổng Tổ chức', to: '/lender' },
        { label: meta.breadcrumb },
      ]}
    >
      {section === 'overview' ? (
        <LenderOverviewPanel />
      ) : (
        <LenderControlShell
          breadcrumbLabel={meta.breadcrumb}
          title={meta.title}
          subtitle={meta.subtitle}
        >
          {section === 'organization' && <OrganizationReview scope="lender" />}
          {section === 'staff' && <LenderMembersPanel />}
          {section === 'packages' && <LenderPackagesPanel />}
          {section === 'applications' && <LenderApplicationsPanel />}
          {section === 'activity' && <V2InboxPanel scope="lender" />}
        </LenderControlShell>
      )}
    </PortalGuard>
  );
}

export function AdminWorkspacePage({
  section = 'overview',
}: {
  section?: AdminSection;
}) {
  const meta = ADMIN_SECTION_META[section];

  return (
    <PortalGuard
      requiredPortal="admin"
      useCustomShell
      breadcrumbs={[
        { label: 'Quản trị FinTrust', to: '/admin' },
        { label: meta.breadcrumb },
      ]}
    >
      {section === 'overview' ? (
        <AdminControlCenter />
      ) : section === 'monitoring' ? (
        <AdminMonitoringView />
      ) : (
        <AdminControlShell
          breadcrumbLabel={meta.breadcrumb}
          title={meta.title}
          subtitle={meta.subtitle}
        >
          {section === 'organizations' && <OrganizationReview scope="admin" />}
          {section === 'review-queue' && <AdminApplicationsPanel />}
          {section === 'lookups' && <AdminLookupPage />}
          {section === 'inbox' && <V2InboxPanel scope="admin" />}
        </AdminControlShell>
      )}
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
