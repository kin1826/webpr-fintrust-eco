# Hợp đồng dữ liệu v1

Đây là đặc tả Markdown cho commit nền sau duyệt. Codex hiện thực các type và method theo tên dưới đây. Gemini dùng DTO và service thông qua `useDemo()`. Tất cả thực thể và phiên trong hợp đồng đều thuộc bản demo.

## Thực thể và kiểu

| Type | Trường và quan hệ |
|---|---|
| `User` | `id`, `displayName`, `email`, `kind: 'LENDER' \| 'PLATFORM_ADMIN'`. Tài khoản demo dùng miền `example.invalid` |
| `Organization` | `id`, `name`, `kind: 'BANK' \| 'FINANCE_COMPANY'`, `summary`, `verificationRef`, `status: 'DRAFT' \| 'PENDING_VERIFICATION' \| 'ACTIVE' \| 'REJECTED' \| 'SUSPENDED'` |
| `OrganizationMember` | `orgId`, `userId`, `role: 'LENDER_OWNER' \| 'LENDER_MANAGER' \| 'LENDER_STAFF'`, `status: 'ACTIVE' \| 'REVOKED'`. Tối đa một membership cho mỗi cặp |
| `OrganizationInvitation` | `id`, `orgId`, `email`, `role: 'LENDER_MANAGER' \| 'LENDER_STAFF'`, `status: 'PENDING' \| 'ACCEPTED' \| 'REVOKED'`, `createdAt` |
| `PackageTerms` | `minAmountVnd`, `maxAmountVnd`, `annualRateBps`, `minTermMonths`, `maxTermMonths`, `minFhs: number \| null`, `repaymentMethod: 'AMORTIZED_FIXED'`, `conditions: string[]` |
| `LoanPackage` | `id`, `orgId`, `name`, `description`, `terms: PackageTerms`, `status: 'DRAFT' \| 'OPEN' \| 'PAUSED' \| 'CLOSED'`, `publishedAt: string \| null`, `expiresAt: string \| null`, `createdBy`, `createdAt`, `updatedAt`. `EXPIRED` là trạng thái hiệu lực tính khi đọc |
| `LoanApplication` | `id`, `orgId`, `packageId`, `borrowerLabel`, `requestedAmountVnd`, `termMonths`, `termsSnapshot: PackageTerms`, `assigneeUserId: string \| null`, `status: 'SUBMITTED' \| 'ASSESSING' \| 'DECISION_PENDING' \| 'APPROVED' \| 'REJECTED' \| 'CANCELLED'`, `workProgress: 'NEW' \| 'IN_PROGRESS' \| 'NEEDS_MANAGER'`, `submittedAt` |
| `FinancialAssessment` | `id`, `applicationId`, `fhs: number \| null`, `checks: { label: string; outcome: 'PASS' \| 'FAIL' \| 'UNKNOWN'; detail: string }[]`, `mockInsight`, `recordedAt` |
| `Loan`, `Repayment` | Khoản vay có `id`, `applicationId`, `orgId`, `principalVnd`, `status: 'PENDING_DISBURSEMENT' \| 'ACTIVE' \| 'REPAYING' \| 'OVERDUE' \| 'SETTLED'`. Kỳ trả có `id`, `loanId`, `dueAt`, `amountVnd`, `status: 'DUE' \| 'PAID' \| 'OVERDUE'` |
| `MockTransaction` | `id`, `orgId`, `applicationId`, `reference` dạng `SIM-*`, `status: 'PENDING' \| 'CONFIRMED' \| 'FAILED'`, `createdAt`. Có thể vắng ở một hồ sơ |
| `Notification`, `AuditLog` | Thông báo gồm `id`, `userId`, `orgId`, `message`, `createdAt`. Nhật ký gồm `id`, `orgId`, `actorId`, `action`, `targetId`, `createdAt`. Nội dung nhật ký tránh sao chép hồ sơ và FHS |

ID và ngày là chuỗi, ngày lưu dạng ISO UTC. Tiền là số nguyên VND, lãi suất lưu basis points (1.250 bps = 12,50%/năm), kỳ hạn là số tháng nguyên. Giờ dùng cho rule là clock được tiêm vào service để test được biên hết hạn. Seed dùng mốc tương đối lúc tạo/reset, giữ nguyên trên reload.

## Interface và DTO

- `Result<T>` gồm `{ ok: true; data: T }` hoặc `{ ok: false; error: { code: ErrorCode; message: string; fieldErrors?: Record<string, string> } }`. `ErrorCode` gồm `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `STORAGE_ERROR`. Tất cả method trả `Promise<Result<T>>`. Danh sách rỗng là kết quả thành công.
- `Session` gồm `userId`, `displayName`, `role: LenderRole | 'PLATFORM_ADMIN'`, `orgId: string | null`. Guest tương ứng `null`. `DemoAccount` gồm các trường của `Session` và `selectable: boolean`. Service đọc lại membership hiện hành ở mỗi request và hủy phiên nếu đã thu hồi.
- `PublicOrganization` gồm `id`, `name`, `kind`, `summary`. `PublicPackage` gồm `id`, `name`, `description`, `terms`, `publishedAt`, `expiresAt`, `organization: PublicOrganization`. `PackageView` bổ sung `effectiveStatus` vào `LoanPackage`.
- `PackageInput` gồm `name`, `description`, `terms`, `expiresAt`. TypeScript dùng cấu trúc trong bảng làm nguồn thống nhất. Gói nháp cần tên hợp lệ, biểu mẫu seed cung cấp mặc định hợp lệ cho các trường bắt buộc.
- `PublicQuery` gồm tùy chọn `q`, `amountVnd`, `maxAnnualRateBps`, `termMonths`, `orgId`, `sort?: 'NEWEST' | 'RATE_ASC' | 'AMOUNT_DESC'`. Từ khóa chuẩn hóa chữ hoa/thường và dấu tiếng Việt. Lọc số tiền và kỳ hạn trong khoảng gồm hai đầu. Sort hòa thì dùng `id`.
- `ApplicationDetail` gồm `application`, `assessment: FinancialAssessment | null`, `transaction: MockTransaction | null`. `RepaymentView` gồm `loan`, `repayments`. `Estimate` gồm `monthlyVnd`, `totalInterestVnd`, `totalPaidVnd`.

| Nhóm | Method và kết quả bên trong Result |
|---|---|
| Phiên | `auth.listAccounts() → DemoAccount[]`, `auth.selectAccount(userId, orgId?) → Session`, `auth.signOut() → null`, `demo.reset() → null` |
| Public | `public.listPackages(query?) → PublicPackage[]`, `public.getPackage(id) → PublicPackage`, `public.listOrganizations() → PublicOrganization[]`, `public.getOrganization(id) → PublicOrganization`, `public.estimatePayment({packageId, amountVnd, termMonths}) → Estimate` |
| Tổ chức và gói | `lender.getOrganization() → Organization`, `lender.submitOrganization({summary}) → Organization`, `lender.listPackages() → PackageView[]`, `lender.getPackage(id) → PackageView`, `lender.createPackage(input) → PackageView`, `lender.updatePackage(id,input) → PackageView`, `lender.changePackageStatus(id,action) → PackageView` với action `PUBLISH, PAUSE, RESUME, CLOSE` |
| Nhân sự | `lender.listStaff() → {members: (OrganizationMember & {displayName: string; email: string})[]; invitations: OrganizationInvitation[]}`, `lender.invite({email,role}) → OrganizationInvitation`, `lender.acceptDemoInvitation(invitationId) → OrganizationMember`, `lender.setMemberRole(userId,role) → OrganizationMember`, `lender.revokeMember(userId) → OrganizationMember` |
| Hồ sơ và hoạt động | `lender.listApplications({q?, status?}?) → LoanApplication[]`, `lender.getApplication(id) → ApplicationDetail`, `lender.assignApplication(id,userId) → LoanApplication`, `lender.updateProgress(id,progress) → LoanApplication`, `lender.listLoans() → RepaymentView[]`, `lender.listNotifications() → Notification[]` |
| Admin | `admin.listOrganizations() → Organization[]`, `admin.getOrganization(id) → Organization`, `admin.changeOrganizationStatus(id,action) → Organization` với action `APPROVE, REJECT, SUSPEND, REACTIVATE`. `admin.listPackages() → PackageView[]`, `admin.listMembers() → (OrganizationMember & {displayName: string; email: string})[]`, `admin.listTransactions() → MockTransaction[]`, `admin.listAuditLogs({orgId?, action?}?) → AuditLog[]` |

Dashboard tổng hợp từ query được cấp quyền. Ở Phase 01, service facade có đầy đủ danh sách method để hai nhánh compile cùng hợp đồng; method chưa triển khai trả lỗi rõ ràng kèm thông báo “Chức năng chưa sẵn sàng” trong bản dev và được thay thế trước nghiệm thu phạm vi tương ứng.

## Quyền và quy tắc chuyển trạng thái

| Nghiệp vụ | Guest | Owner | Manager | Staff | Admin |
|---|---|---|---|---|---|
| Đọc Public DTO | Có | Có | Có | Có | Có |
| Nộp tổ chức mẫu | — | Tổ chức của mình | — | — | — |
| Đọc gói nội bộ, tạo nháp/sửa và thay đổi trạng thái | — | Cùng tổ chức | Cùng tổ chức | — | Giám sát qua Admin API |
| Xem hồ sơ | — | Cùng tổ chức | Cùng tổ chức | Được phân công trong cùng tổ chức | — |
| Phân công / cập nhật tiến độ | — | Có | Có | Tiến độ hồ sơ được giao | — |
| Mời, đổi và thu hồi thành viên | — | Manager/Staff cùng tổ chức | — | — | Đọc danh sách qua Admin API |
| Xác minh, khóa, mở lại tổ chức | — | — | — | — | Có |
| Đọc chứng cứ | — | Hồ sơ được cấp quyền | Hồ sơ được cấp quyền | Hồ sơ được giao | Trạng thái/mã giả lập qua Admin API |

- Các truy vấn nội bộ dùng `orgId` từ phiên. ID tài nguyên ngoài scope trả `NOT_FOUND`. Role thiếu năng lực trả `FORBIDDEN`. Owner dự thảo/chờ duyệt/bị từ chối chỉ xem tổ chức và dùng nháp theo quy tắc. Tổ chức suspended được xem tiến độ xác minh, các thao tác vận hành bị chặn. Gửi hồ sơ từ `DRAFT/REJECTED → PENDING_VERIFICATION`; Admin duyệt/từ chối từ pending, khóa từ active, mở lại từ suspended.
- Gói công khai khi tổ chức `ACTIVE`, gói `OPEN`, `publishedAt <= now` và `expiresAt` rỗng hoặc `now < expiresAt`. Điều kiện dùng chung cho mọi truy cập công khai. `EXPIRED` áp dụng khi đến hạn với gói `OPEN/PAUSED` và không lưu đè trạng thái gốc. Publish từ draft, pause từ open, resume từ paused, close từ open/paused. Gói đã hết hạn hoặc đóng chỉ đọc trong demo. Publish/resume cần tổ chức active. Thao tác không hợp lệ trả `CONFLICT`. Sửa gói cập nhật bản hiện tại, hồ sơ giữ snapshot.
- Validate tên sau trim, chuỗi hiển thị có giới hạn 120 ký tự cho tên và 500 cho mô tả, số tiền nguyên dương tới 10 tỷ VND, min ≤ max, kỳ hạn 1–120 tháng, lãi 0–10.000 bps, FHS rỗng hoặc nguyên 0–1000. Nếu có ngày hết hạn khi lưu, ngày phải hợp lệ và trong tương lai. Form hiển thị lỗi theo field. Kỳ hạn và số tiền đưa vào estimator phải thuộc điều khoản gói.
- Ước tính theo công thức `A = P × r / (1 − (1+r)^(-n))`, `r = annualRateBps / 10000 / 12`. Với `r = 0`, dùng `P/n`. Tính tổng từ giá trị chưa làm tròn, sau đó làm tròn VND ở đầu ra. Không dùng công cụ này để đánh giá khả năng trả hoặc cam kết hạn mức.
- Chấp nhận lời mời là thao tác mô phỏng của Owner, tạo hoặc kích hoạt lại membership cho địa chỉ demo. Chặn lời mời trùng đang chờ hoặc thành viên đã active. Email được chuẩn hóa và giới hạn ở `example.invalid`. Chỉ gán hồ sơ cho Staff active trong cùng tổ chức. Nếu thu hồi Staff hoặc đổi Staff thành Manager, bỏ phân công hiện tại của họ trong cùng thao tác. Quyền Owner được giữ riêng. Mỗi mutation nghiệp vụ ghi audit cùng lần commit store. Reset chỉ thao tác dữ liệu demo.
- UI có thể ẩn/khóa nút theo quyền, service vẫn xác thực cả query và mutation. Admin DTO chỉ chứa dữ liệu cần cho giám sát, tham chiếu chứng cứ là ID giả lập, không đọc borrower hay FHS.

## Bộ seed và tình huống

| Nhóm | Mẫu cần có |
|---|---|
| Tổ chức | Hải Đăng Demo và Mộc Ánh Demo đang active, Bến Mây Demo chờ duyệt, Đồi Gió Demo suspended. Thêm Vườn Sáng Demo ở draft để diễn luồng gửi hồ sơ |
| Phiên | Owner/Manager/Staff Hải Đăng, Owner hoặc Staff Mộc Ánh cho thử nghiệm cách ly, Owner Vườn Sáng, Owner Bến Mây, Platform Admin. Người dùng mới xuất hiện sau chấp nhận lời mời |
| Gói | Tối thiểu ba gói công khai để so sánh, một nháp tổ chức chờ duyệt, một paused, một hết hạn, một thuộc tổ chức suspended, một closed |
| Hồ sơ | Ít nhất một hàng cho ba trạng thái đang xử lý/duyệt/từ chối và một ở tổ chức khác. Các trường hợp FHS đạt/chưa đạt/thiếu. Một hồ sơ được giao Staff và một chưa giao |
| Hoạt động | Khoản vay đang trả và đã tất toán, kỳ đến hạn và đã trả. Thông báo theo người dùng. Ba trạng thái chứng cứ `SIM-*`. Audit mẫu và audit sinh từ mutation |

Khi chuyển sang Backend, giữ envelope/DTO hoặc version hóa có chủ đích. Server suy ra actor và scope từ phiên xác thực, giữ quyền và audit cùng giao dịch nghiệp vụ. Không đưa dữ liệu định danh, tài chính cá nhân hay FHS lên blockchain công khai.
