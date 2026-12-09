# FinTrust Prototype v0.1

FinTrust là nền tảng kết nối khách tìm gói vay với tổ chức cho vay. Bản demo gồm Web cho khách, Lender và Admin, cùng app iOS riêng cho người vay. Hai ứng dụng nằm chung repo và truy cập dữ liệu giả lập qua cùng API HTTP.

## Chạy demo đăng ký đến giải ngân

Chạy các lệnh từ thư mục `fintrust-pr`. Cài dependency một lần bằng `npm ci`.

Terminal 1 mở API và tạo snapshot dữ liệu mẫu riêng cho lần chạy:

```bash
PORT=4061 FINTRUST_DATA_DIR="$(mktemp -d)" npm run dev:api
```

Terminal 2 mở Web, trỏ về cùng API:

```bash
FINTRUST_API_TARGET=http://127.0.0.1:4061 npm run dev -w @fintrust/web -- --host 127.0.0.1 --port 5181 --strictPort
```

Mở [FinTrust Full Demo](http://127.0.0.1:5181/full-demo). Kiểm tra API tại [health](http://127.0.0.1:4061/api/v1/health). Giữ cả hai Terminal chạy trong lúc dùng demo.

### Mở iOS trong Xcode

1. Chạy `open apps/ios/FinTrust.xcodeproj`. Chọn scheme **FinTrust** và Simulator **iPhone 17 Pro, iOS 26.5** hoặc một Simulator tương thích.
2. Vào **Product → Scheme → Edit Scheme → Run → Arguments**. Thêm biến môi trường `FINTRUST_API_BASE_URL` có giá trị `http://127.0.0.1:4061/api/v1/`. Bỏ chọn launch argument `--preview` nếu đang bật, rồi nhấn **⌘R**.
3. Xcode 26 trở lên biên dịch Liquid Glass. Deployment target là iOS 17. Bài kiểm Reduce Transparency đã chạy trên iOS 26.5. Fallback trên iOS 17–18 cần Simulator runtime tương ứng.

### Luồng nhanh qua iOS và Web

1. Trên iOS, chọn **Minh Anh Demo** (đã xác minh và liên kết sẵn). Tab **Sức khỏe** hiển thị FHS **720/1.000**. Chọn **Gói vay → Hải Đăng Linh Hoạt**, nhập **20.000.000 đồng / 12 tháng**, xem lại và xác nhận. Ghi mã `app-…`.
2. Trên Web `/full-demo`, chọn **Platform Admin** ở ô chuyển vai trò. Mở **Admin: Hàng đợi duyệt**, chọn đúng mã hồ sơ. Kiểm báo cáo AI mô phỏng có mã `report-…`, nhập lý do rồi bấm **Duyệt hồ sơ**.
3. Chuyển sang **Nguyễn Hải Đăng (LENDER_OWNER)**, mở **Hồ sơ & Giải ngân**, chọn lại đúng mã. Đối chiếu mã báo cáo với Admin. Bấm **Đồng ý giải ngân mô phỏng**. Web hiển thị biên nhận `SIM-CREDIT-…`. Với snapshot mới và khoản 20 triệu, số dư Minh Anh tăng từ 25 triệu lên 45 triệu. Gửi lại cùng yêu cầu trả về cùng biên nhận.
4. Quay lại **Hồ sơ của tôi** trên iOS, mở cùng hồ sơ, kéo xuống để cập nhật. Đối chiếu kết quả giải ngân và số dư demo. Mã `SIM-CREDIT-…` trên Web nằm ở dòng **Mã bút toán** trên iOS. Muốn kiểm nhánh từ chối, nộp hồ sơ mới rồi cho Admin từ chối, hoặc cho Admin duyệt và ngân hàng từ chối giải ngân. Cả hai nhánh đều không ghi có.

### Thử đăng ký mới và quản lý tổ chức

- **Người vay trên iOS.** Tại **Tài khoản**, chọn đăng ký bằng email mới có đuôi `@example.invalid`, mật khẩu demo từ 8 ký tự. Có thể xem gói ngay. Trước khi gửi hồ sơ, xác minh bằng `ID-DEMO-001` (hoặc thử `ID-DEMO-RETRY` để xem nhánh thất bại), bật đồng ý chia sẻ dữ liệu mẫu và liên kết ngân hàng. Chọn tài khoản nhận thu nhập làm tài khoản chính. Người vay chỉ thấy điểm FHS tổng khi dữ liệu đủ.
- **Tổ chức trên Web.** Tại **Phiên & Đăng ký**, đăng ký Owner bằng email demo mới. Ở **Tổ chức**, gửi hồ sơ xác minh. Đổi sang Platform Admin và duyệt ở **Admin: Tổ chức**, sau đó đăng nhập lại bằng tài khoản Owner vừa tạo. Vào **Nhân sự** để mời và chấp nhận nhân viên mẫu. Vào **Gói vay** để tạo và công bố một gói. Tải lại tab **Gói vay** trên iOS để thấy gói mới.
- Các phiên seed cũng truy cập được [Staff](http://127.0.0.1:5181/lender/staff) và [Activity](http://127.0.0.1:5181/lender/activity) qua cùng API. Chọn Owner Hải Đăng trước khi mở hai màn này.

| Tài liệu | Nội dung |
|---|---|
| [Sản phẩm và phạm vi](docs/01-PRODUCT-SCOPE.md) | Mục tiêu, vai trò, luồng và quyết định mở |
| [Màn hình và UX](docs/02-SCREENS-UX.md) | Sitemap, tương tác và tiêu chí giao diện |
| [Kiến trúc](docs/03-ARCHITECTURE.md) | Cấu trúc monorepo, Xcode và API dùng chung |
| [Hợp đồng dữ liệu](docs/04-DATA-CONTRACT.md) | Schema, service, quyền, validation và seed |
| [Kế hoạch và phân công](docs/05-DELIVERY-PLAN.md) | Giai đoạn, phụ thuộc, quyền sửa và nghiệm thu |
| [Git và worktree](docs/06-GIT-WORKFLOW.md) | Vị trí, nhánh, đồng bộ và trình tự tích hợp |
| [Kiểm thử và trình diễn](docs/07-TEST-AND-DEMO.md) | Test cases, kịch bản và checklist buổi demo |
| [Ba bản giao việc](docs/prompts/README.md) | Gemini Antigravity Web, Gemini Antigravity iOS và Codex chuẩn bị API |

Bắt đầu duyệt từ [danh sách màn hình](docs/02-SCREENS-UX.md) và [các quyết định cần chốt](docs/01-PRODUCT-SCOPE.md#quyết-định-cần-duyệt).

## Lộ trình v0.2

Bắt đầu từ [kế hoạch demo dùng chung Database và Auth](docs/v0.2/PLAN.md). Các hướng dẫn chạy phía trên áp dụng cho demo hiện tại. Bằng điều phối việc triển khai v0.2 theo từng phase.
