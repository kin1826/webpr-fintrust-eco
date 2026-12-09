# Database và cấu hình v0.2

**Kết luận:** cấu trúc phù hợp để đưa vào repo làm tài liệu đầu vào. Chưa sẵn sàng chạy thẳng trên project Supabase của nhóm. Ba bản sao nguyên gốc nằm trong [reference](reference/). Chỉ migration đã review ở phase 02 mới được đưa vào luồng cài đặt.

| Đã kiểm tĩnh | Ý nghĩa và việc xử lý |
|---|---|
| Schema PostgreSQL gồm 55 bảng, thiết kế chia 8 miền. Có FK liên kết phiên bản gói/tổ chức, consent/người vay, tài khoản nhận/người vay. Có unique index cho lần giải ngân đang xử lý hoặc thành công. | Giữ các ràng buộc này; test hai tenant, hai người vay, submit trùng và disburse đồng thời bằng PostgreSQL. |
| DDL tạo schema mới. Seed có 144 lệnh INSERT trong một transaction và giả định DB trống. | Kiểm tra catalog và migration history chỉ đọc trước. Dùng DB thử độc lập để áp migration, so diff, kiểm privilege và seed hai lần. Không chạy lại seed nguyên bản trên DB có dữ liệu. |
| SQL tạo 6 user, 5 role đăng nhập. Guest là khách công khai. Seed chưa có auth_subject và không tạo Auth identity. API cũ có 9 tài khoản cố định, trong đó có 4 owner của các tổ chức khác nhau. | Lập bảng ánh xạ cả hai nguồn qua định danh ổn định. Thống kê tài khoản demo đăng ký thêm trong snapshot thử riêng nếu có. Đối soát từng vai trò, tenant, trạng thái tổ chức. Không gộp chỉ theo tên hoặc vai trò. Tài khoản cũ có thể dùng ID dạng chữ, SQL dùng UUID. |
| Seed có gói nháp, hai hồ sơ nháp, fixture FHS 82 và 52, thiếu quy đổi chỉ số và dữ liệu xác minh đủ cho ca duyệt. | Có bước duyệt tổ chức và publish gói; fixture demo end-to-end riêng có consent, CCCD, ngân hàng và dữ liệu đủ. Đối chiếu score bằng expected của bảng đã duyệt. |
| loan_applications.status và lender_decisions hướng đến ngân hàng quyết định. Chưa có bản ghi quyết định riêng của Admin FinTrust theo luồng hiện tại. | Bổ sung migration chuyển trạng thái và bảng quyết định Admin lưu actor, kết quả, lý do, thời gian. Tách quyết định tín dụng demo, xác nhận ngân hàng và kết quả thanh toán. |
| notifications có user_id/read_at, outbox_jobs có idempotency_key. SQL không cấp sẵn mô hình quyền runtime cho từng màn. | Xác định người nhận theo membership và assignment. Unique theo sự kiện + người nhận, ghi outbox cùng transaction với nghiệp vụ, retry an toàn. Schema riêng qua API, giới hạn grants và kiểm tra quyền tenant trên mọi request. |
| Chưa có bằng chứng chạy hai script trên PostgreSQL tại phiên review này. initdb của Homebrew libpq thiếu executable postgres. | Phase 02 chạy trên PostgreSQL/Supabase local hoặc DB demo trống đã được chỉ định. Bàn giao version, migration log, số bản ghi, test restart/seed lại và kết quả FK. |

## Điền cấu hình

Mở `.env` tại gốc **fintrust-pr** trên máy Bằng. Mẫu version control là [ .env.example ](../../.env.example). Điền giá trị trực tiếp trên máy, chỉ cho tiến trình backend đọc. Không gửi nội dung qua chat, report hay file điều phối. Tên biến là contract cấu hình cho phase 02–03. API snapshot hiện tại chưa đọc các biến v0.2.

| Biến | Giá trị mong đợi |
|---|---|
| DATABASE_URL | Connection string PostgreSQL của database demo, role API với quyền nghiệp vụ tối thiểu. Lấy host, port, database và TLS theo Connect của đúng project. Encode ký tự đặc biệt trong password khi tạo URI. |
| MIGRATION_DATABASE_URL | URI của role được phép tạo schema/chạy migration. Bằng điền khi giao phase có quyền DDL. |
| SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY | Project URL và publishable key cùng project để adapter Auth đăng ký/đăng nhập. |
| SUPABASE_SECRET_KEY | Khóa backend quản trị Auth, chỉ nạp cho lệnh provision tài khoản mẫu đã duyệt. Tách khỏi runtime Web/iOS và tiến trình API thường. |
| FINTRUST_ENV, PORT, FINTRUST_OTP_ENABLED, FINTRUST_BANK_MODE, FINTRUST_KYC_MODE, FINTRUST_CHAIN_MODE | Giữ mặc định demo. Phase 02 phải fail rõ nếu thiếu cấu hình DB/Auth cho mode DB, tránh rơi về snapshot. |

Ba worktree có thư mục gốc khác nhau. Khi triển khai, BE nhận **đường dẫn env tường minh** tới bản local của Bằng và kiểm tra project đích bằng thông tin không bí mật. Web tiếp tục dùng proxy API, iOS dùng FINTRUST_API_BASE_URL. Không chép DB URI hoặc admin secret vào hai client.

Sổ đối soát/đăng nhập cục bộ là `docs/private/demo-accounts.md` trong fintrust-pr, đã thêm ignore. Hiện chỉ có định danh fixture và chỗ điền email/tham chiếu mật khẩu. Khi provision, sinh mật khẩu riêng và ghi trạng thái từng dòng. Fixture trong SQL là dữ liệu mẫu công khai. Chỉ đặt alias công khai được duyệt lên ô tài khoản mẫu. Không nhúng mật khẩu, Gmail riêng hoặc token vào source/bundle.

## Kiểm thử Auth cần bàn giao

- Tạo tài khoản dùng Gmail thử nghiệm do đội kiểm soát + mật khẩu riêng của FinTrust. Bỏ whitelist example.invalid của demo cũ trong mode mới. Chính sách demo phải cho login trước khi bật OTP, tách hẳn khỏi production và không gắn nhãn email đã xác minh bằng OTP.
- Tách subject Auth khỏi UUID nghiệp vụ. Retry khi tạo profile lỗi phải nối lại đúng identity, tránh trùng role/hồ sơ. Không cho self-register Admin hoặc tự cấp quyền tổ chức đã duyệt.
- API xác minh token với Auth của đúng project và kiểm tra quyền từ DB. Test sai mật khẩu, email trùng, token thiếu/hết hạn, logout, truy cập tenant khác và restart. OTP tương lai có challenge, purpose, TTL, giới hạn thử/gửi lại và trạng thái verified; không có mã cố định hoặc endpoint bypass.
