import type {
  DemoAccount,
  LoanApplication,
  LoanPackage,
  Organization,
  OrganizationMember,
  User,
} from '../types/contracts';

export interface PreviewDatabase {
  users: User[];
  organizations: Organization[];
  members: OrganizationMember[];
  packages: LoanPackage[];
  applications: LoanApplication[];
  demoAccounts: DemoAccount[];
}

export function createSeedDatabase(now: Date = new Date()): PreviewDatabase {
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 86_400_000).toISOString();
  const daysFromNow = (days: number) =>
    new Date(now.getTime() + days * 86_400_000).toISOString();

  const users: User[] = [
    {
      id: 'user-hd-owner',
      displayName: 'Nguyễn Minh Hải (Giả lập)',
      email: 'owner.haidang@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-hd-manager',
      displayName: 'Trần Thu Hà (Giả lập)',
      email: 'manager.haidang@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-hd-staff',
      displayName: 'Lê Quốc Bảo (Giả lập)',
      email: 'staff.haidang@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-ma-owner',
      displayName: 'Phạm Lan Anh (Giả lập)',
      email: 'owner.mocanh@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-vs-owner',
      displayName: 'Đỗ Hoàng Nam (Giả lập)',
      email: 'owner.vuonsang@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-bm-owner',
      displayName: 'Vũ Ngọc Mai (Giả lập)',
      email: 'owner.benmay@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-dg-owner',
      displayName: 'Bùi Đức Thịnh (Giả lập)',
      email: 'owner.doigio@example.invalid',
      kind: 'LENDER',
    },
    {
      id: 'user-admin',
      displayName: 'Quản trị FinTrust (Giả lập)',
      email: 'admin.platform@example.invalid',
      kind: 'PLATFORM_ADMIN',
    },
    {
      id: 'user-borrower-1',
      displayName: 'Khách hàng An (Giả lập)',
      email: 'borrower.an@example.invalid',
      kind: 'BORROWER',
    },
    {
      id: 'user-borrower-2',
      displayName: 'Khách hàng Bình (Giả lập)',
      email: 'borrower.binh@example.invalid',
      kind: 'BORROWER',
    },
  ];

  const organizations: Organization[] = [
    {
      id: 'org-hai-dang',
      name: 'Hải Đăng Demo',
      kind: 'BANK',
      summary:
        'Ngân hàng thương mại giả lập chuyên cung cấp gói vay tiêu dùng và hỗ trợ hộ kinh doanh minh bạch.',
      verificationRef: 'VER-HD-2026-001',
      status: 'ACTIVE',
    },
    {
      id: 'org-moc-anh',
      name: 'Mộc Ánh Demo',
      kind: 'FINANCE_COMPANY',
      summary:
        'Công ty tài chính giả lập tập trung khoản vay nhanh hạn mức vừa và nhỏ với điều kiện rõ ràng.',
      verificationRef: 'VER-MA-2026-002',
      status: 'ACTIVE',
    },
    {
      id: 'org-ben-may',
      name: 'Bến Mây Demo',
      kind: 'BANK',
      summary:
        'Tổ chức đối tác giả lập đã nộp hồ sơ xác minh mẫu và đang chờ Quản trị nền tảng phê duyệt.',
      verificationRef: 'VER-BM-2026-003',
      status: 'PENDING_VERIFICATION',
    },
    {
      id: 'org-doi-gio',
      name: 'Đồi Gió Demo',
      kind: 'FINANCE_COMPANY',
      summary:
        'Tổ chức giả lập đang bị tạm khóa để mô phỏng việc ẩn toàn bộ gói vay khỏi Marketplace.',
      verificationRef: 'VER-DG-2026-004',
      status: 'SUSPENDED',
    },
    {
      id: 'org-vuon-sang',
      name: 'Vườn Sáng Demo',
      kind: 'FINANCE_COMPANY',
      summary:
        'Tổ chức mới khởi tạo ở trạng thái Bản nháp phục vụ kịch bản nộp hồ sơ xác minh từ đầu.',
      verificationRef: 'VER-VS-2026-005',
      status: 'DRAFT',
    },
  ];

  const members: OrganizationMember[] = [
    {
      orgId: 'org-hai-dang',
      userId: 'user-hd-owner',
      role: 'LENDER_OWNER',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-hai-dang',
      userId: 'user-hd-manager',
      role: 'LENDER_MANAGER',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-hai-dang',
      userId: 'user-hd-staff',
      role: 'LENDER_STAFF',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-moc-anh',
      userId: 'user-ma-owner',
      role: 'LENDER_OWNER',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-vuon-sang',
      userId: 'user-vs-owner',
      role: 'LENDER_OWNER',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-ben-may',
      userId: 'user-bm-owner',
      role: 'LENDER_OWNER',
      status: 'ACTIVE',
    },
    {
      orgId: 'org-doi-gio',
      userId: 'user-dg-owner',
      role: 'LENDER_OWNER',
      status: 'ACTIVE',
    },
  ];

  const packages: LoanPackage[] = [
    {
      id: 'pkg-hd-tieu-dung',
      orgId: 'org-hai-dang',
      name: 'Vay Tiêu Dùng An Tâm',
      description:
        'Gói vay tín chấp lãi suất cố định theo dư nợ giảm dần, phù hợp nhu cầu chi tiêu cá nhân và gia đình.',
      terms: {
        minAmountVnd: 10_000_000,
        maxAmountVnd: 150_000_000,
        annualRateBps: 1200,
        minTermMonths: 6,
        maxTermMonths: 36,
        minFhs: 620,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: [
          'Có thu nhập định kỳ tối thiểu 8 triệu VND/tháng (giả lập)',
          'Không có dư nợ quá hạn nhóm xấu trong 12 tháng gần nhất',
          'Điểm FHS giả lập từ 620 trở lên',
        ],
      },
      status: 'OPEN',
      publishedAt: daysAgo(10),
      expiresAt: daysFromNow(90),
      createdBy: 'user-hd-owner',
      createdAt: daysAgo(12),
      updatedAt: daysAgo(10),
    },
    {
      id: 'pkg-hd-kinh-doanh',
      orgId: 'org-hai-dang',
      name: 'Vốn Lưu Động Hộ Kinh Doanh',
      description:
        'Hỗ trợ bổ sung vốn nhập hàng và xoay vòng dòng tiền cho hộ kinh doanh nhỏ với kỳ hạn linh hoạt.',
      terms: {
        minAmountVnd: 30_000_000,
        maxAmountVnd: 500_000_000,
        annualRateBps: 1050,
        minTermMonths: 12,
        maxTermMonths: 60,
        minFhs: 680,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: [
          'Hoạt động kinh doanh tối thiểu 6 tháng (giả lập)',
          'Có sao kê dòng tiền tham chiếu',
          'Điểm FHS giả lập tối thiểu 680',
        ],
      },
      status: 'OPEN',
      publishedAt: daysAgo(6),
      expiresAt: daysFromNow(120),
      createdBy: 'user-hd-manager',
      createdAt: daysAgo(8),
      updatedAt: daysAgo(6),
    },
    {
      id: 'pkg-ma-linh-hoat',
      orgId: 'org-moc-anh',
      name: 'Tín Dụng Nhanh Mộc Ánh',
      description:
        'Khoản vay hạn mức vừa và nhỏ, phê duyệt minh họa nhanh cho nhu cầu thanh toán đột xuất.',
      terms: {
        minAmountVnd: 5_000_000,
        maxAmountVnd: 60_000_000,
        annualRateBps: 1550,
        minTermMonths: 3,
        maxTermMonths: 24,
        minFhs: 550,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: [
          'Độ tuổi từ 20 đến 60 (giả lập)',
          'Xác thực thông tin cơ bản trên ứng dụng iOS demo',
        ],
      },
      status: 'OPEN',
      publishedAt: daysAgo(4),
      expiresAt: null,
      createdBy: 'user-ma-owner',
      createdAt: daysAgo(5),
      updatedAt: daysAgo(4),
    },
    {
      id: 'pkg-ma-uu-dai-0',
      orgId: 'org-moc-anh',
      name: 'Gói Trả Góp 0% Giáo Dục',
      description:
        'Gói minh họa lãi suất 0%/năm phục vụ học phí và đào tạo nghề trong ngắn hạn.',
      terms: {
        minAmountVnd: 6_000_000,
        maxAmountVnd: 40_000_000,
        annualRateBps: 0,
        minTermMonths: 6,
        maxTermMonths: 12,
        minFhs: null,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: [
          'Áp dụng cho học viên hoặc phụ huynh tại cơ sở liên kết mẫu',
          'Không yêu cầu điểm FHS tối thiểu',
        ],
      },
      status: 'OPEN',
      publishedAt: daysAgo(2),
      expiresAt: daysFromNow(60),
      createdBy: 'user-ma-owner',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(2),
    },
    {
      id: 'pkg-hd-paused',
      orgId: 'org-hai-dang',
      name: 'Gói Tiêu Dùng Tạm Dừng',
      description: 'Gói đang tạm dừng để minh họa trạng thái PAUSED ẩn khỏi Public.',
      terms: {
        minAmountVnd: 10_000_000,
        maxAmountVnd: 80_000_000,
        annualRateBps: 1300,
        minTermMonths: 6,
        maxTermMonths: 24,
        minFhs: 600,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Gói đang tạm dừng công bố'],
      },
      status: 'PAUSED',
      publishedAt: daysAgo(15),
      expiresAt: daysFromNow(45),
      createdBy: 'user-hd-owner',
      createdAt: daysAgo(16),
      updatedAt: daysAgo(1),
    },
    {
      id: 'pkg-hd-expired',
      orgId: 'org-hai-dang',
      name: 'Gói Khuyến Mãi Đã Hết Hạn',
      description: 'Gói minh họa trạng thái hiệu lực EXPIRED khi quá ngày hết hạn.',
      terms: {
        minAmountVnd: 10_000_000,
        maxAmountVnd: 50_000_000,
        annualRateBps: 990,
        minTermMonths: 6,
        maxTermMonths: 18,
        minFhs: 650,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Đã hết thời gian hiệu lực công bố'],
      },
      status: 'OPEN',
      publishedAt: daysAgo(40),
      expiresAt: daysAgo(2),
      createdBy: 'user-hd-owner',
      createdAt: daysAgo(41),
      updatedAt: daysAgo(40),
    },
    {
      id: 'pkg-ma-closed',
      orgId: 'org-moc-anh',
      name: 'Gói Mùa Xuân Đã Đóng',
      description: 'Gói đã đóng vĩnh viễn ở trạng thái CLOSED (chỉ đọc).',
      terms: {
        minAmountVnd: 5_000_000,
        maxAmountVnd: 30_000_000,
        annualRateBps: 1400,
        minTermMonths: 3,
        maxTermMonths: 12,
        minFhs: 500,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Chương trình đã kết thúc'],
      },
      status: 'CLOSED',
      publishedAt: daysAgo(50),
      expiresAt: daysFromNow(10),
      createdBy: 'user-ma-owner',
      createdAt: daysAgo(52),
      updatedAt: daysAgo(5),
    },
    {
      id: 'pkg-bm-draft',
      orgId: 'org-ben-may',
      name: 'Gói Nháp Bến Mây',
      description:
        'Gói nháp của tổ chức đang chờ xác minh — không thể công bố trước khi Admin duyệt.',
      terms: {
        minAmountVnd: 20_000_000,
        maxAmountVnd: 200_000_000,
        annualRateBps: 1150,
        minTermMonths: 12,
        maxTermMonths: 36,
        minFhs: 640,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Chờ tổ chức được Admin xác minh'],
      },
      status: 'DRAFT',
      publishedAt: null,
      expiresAt: daysFromNow(120),
      createdBy: 'user-bm-owner',
      createdAt: daysAgo(3),
      updatedAt: daysAgo(3),
    },
    {
      id: 'pkg-dg-suspended',
      orgId: 'org-doi-gio',
      name: 'Gói Thuộc Tổ Chức Tạm Khóa',
      description:
        'Gói trạng thái OPEN nhưng thuộc Đồi Gió Demo đang SUSPENDED nên bị ẩn khỏi Public.',
      terms: {
        minAmountVnd: 10_000_000,
        maxAmountVnd: 100_000_000,
        annualRateBps: 1350,
        minTermMonths: 6,
        maxTermMonths: 24,
        minFhs: 580,
        repaymentMethod: 'AMORTIZED_FIXED',
        conditions: ['Tổ chức đang tạm khóa'],
      },
      status: 'OPEN',
      publishedAt: daysAgo(20),
      expiresAt: daysFromNow(60),
      createdBy: 'user-dg-owner',
      createdAt: daysAgo(21),
      updatedAt: daysAgo(20),
    },
  ];

  const applications: LoanApplication[] = [
    {
      id: 'APP-HD-1001',
      orgId: 'org-hai-dang',
      packageId: 'pkg-hd-tieu-dung',
      packageName: 'Vay Tiêu Dùng An Tâm',
      borrowerUserId: 'user-borrower-1',
      borrowerLabel: 'Người vay mẫu #01',
      requestedAmountVnd: 45_000_000,
      termMonths: 18,
      termsSnapshot: packages[0].terms,
      assigneeUserId: 'user-hd-staff',
      status: 'ASSESSING',
      workProgress: 'IN_PROGRESS',
      submittedAt: daysAgo(2),
    },
    {
      id: 'APP-HD-1002',
      orgId: 'org-hai-dang',
      packageId: 'pkg-hd-kinh-doanh',
      packageName: 'Vốn Lưu Động Hộ Kinh Doanh',
      borrowerUserId: 'user-borrower-2',
      borrowerLabel: 'Người vay mẫu #02',
      requestedAmountVnd: 120_000_000,
      termMonths: 24,
      termsSnapshot: packages[1].terms,
      assigneeUserId: null,
      status: 'SUBMITTED',
      workProgress: 'NEW',
      submittedAt: daysAgo(1),
    },
    {
      id: 'APP-HD-1003',
      orgId: 'org-hai-dang',
      packageId: 'pkg-hd-tieu-dung',
      packageName: 'Vay Tiêu Dùng An Tâm',
      borrowerUserId: 'user-borrower-1',
      borrowerLabel: 'Người vay mẫu #01',
      requestedAmountVnd: 30_000_000,
      termMonths: 12,
      termsSnapshot: packages[0].terms,
      assigneeUserId: 'user-hd-staff',
      status: 'APPROVED',
      workProgress: 'IN_PROGRESS',
      submittedAt: daysAgo(7),
    },
    {
      id: 'APP-HD-1004',
      orgId: 'org-hai-dang',
      packageId: 'pkg-hd-kinh-doanh',
      packageName: 'Vốn Lưu Động Hộ Kinh Doanh',
      borrowerUserId: 'user-borrower-2',
      borrowerLabel: 'Người vay mẫu #02',
      requestedAmountVnd: 200_000_000,
      termMonths: 36,
      termsSnapshot: packages[1].terms,
      assigneeUserId: null,
      status: 'REJECTED',
      workProgress: 'NEEDS_MANAGER',
      submittedAt: daysAgo(9),
    },
    {
      id: 'APP-MA-2001',
      orgId: 'org-moc-anh',
      packageId: 'pkg-ma-linh-hoat',
      packageName: 'Tín Dụng Nhanh Mộc Ánh',
      borrowerUserId: 'user-borrower-1',
      borrowerLabel: 'Người vay mẫu #01',
      requestedAmountVnd: 25_000_000,
      termMonths: 12,
      termsSnapshot: packages[2].terms,
      assigneeUserId: null,
      status: 'DECISION_PENDING',
      workProgress: 'NEW',
      submittedAt: daysAgo(1),
    },
  ];

  const orgMap = new Map(organizations.map((org) => [org.id, org]));
  const userMap = new Map(users.map((u) => [u.id, u]));

  const demoAccounts: DemoAccount[] = [
    ...members.map((m) => {
      const user = userMap.get(m.userId)!;
      const org = orgMap.get(m.orgId)!;
      return {
        userId: user.id,
        displayName: user.displayName,
        email: user.email,
        role: m.role,
        orgId: org.id,
        orgName: org.name,
        orgStatus: org.status,
        selectable: m.status === 'ACTIVE',
      };
    }),
    {
      userId: 'user-admin',
      displayName: 'Quản trị FinTrust (Giả lập)',
      email: 'admin.platform@example.invalid',
      role: 'PLATFORM_ADMIN',
      orgId: null,
      orgName: 'Nền tảng FinTrust',
      orgStatus: null,
      selectable: true,
    },
  ];

  return {
    users,
    organizations,
    members,
    packages,
    applications,
    demoAccounts,
  };
}
