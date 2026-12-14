# FinTrust

FinTrust là nền tảng mô phỏng quy trình vay vốn, từ xác minh người vay và tính điểm sức khỏe tài chính (FTS) đến xét duyệt, giải ngân và thanh toán. Người vay thao tác trên iOS. Tổ chức cho vay và quản trị viên xử lý hồ sơ trên Web.

## Chạy demo trên máy

Cần Node.js 20 trở lên, macOS với Xcode 26 và iPhone Simulator, cùng cấu hình Supabase demo. Cài Rust nếu cần build Soroban WASM hoặc runner. Nếu bật Testnet, chuẩn bị Stellar CLI và tài khoản ký thử nghiệm. Launcher mặc định dùng Ollama với model `gemma2:9b`.

Từ thư mục gốc của repo:

```bash
npm ci
npm run demo:web-ios
```

| Thành phần | Địa chỉ |
| --- | --- |
| Web và trang đăng nhập | [localhost:5178/login](http://127.0.0.1:5178/login) |
| API v2 và kiểm tra kết nối | [localhost:4427/api/v2/health](http://127.0.0.1:4427/api/v2/health) |
| iOS | Launcher build và mở FinTrust trên iPhone Simulator |

- Điền cấu hình Supabase theo [.env.example](.env.example) và [hướng dẫn chạy demo](docs/loan-assessment-remake/RUN_DEMO.md). Có thể lưu `DATABASE_URL` của role runtime trong `.env.fintrust-runtime.local`. Giữ thông tin đăng nhập và khóa riêng ngoài Git.
- Nếu muốn chạy demo khi chưa có Ollama, dùng `FINTRUST_OLLAMA_ENABLED=0 npm run demo:web-ios`. FinTrust vẫn tính điểm và xét duyệt. Báo cáo dùng nội dung dự phòng khi AI không khả dụng.
- Dùng `npm run demo:web-ios -- --temporary` cho phiên kiểm thử với PostgreSQL tạm. Phiên này cần PostgreSQL 16.
- Nhấn **Ctrl+C** trong Terminal chạy launcher để dừng Web và API.

`npm run dev:api` là lệnh chạy API v1 phục vụ kiểm thử prototype cũ. Bản demo hiện tại dùng API v2 qua launcher ở trên.

## Luồng trình diễn

1. Trên iOS, đăng nhập, xác minh danh tính mô phỏng, liên kết số tài khoản ngân hàng mẫu và tính FTS.
2. Chọn gói vay, nhập số tiền và kỳ hạn, lưu nháp hoặc xác nhận gửi hồ sơ.
3. Trên Web Admin, mở hồ sơ và **Workflow Visualizer** để theo dõi bản chụp dữ liệu, kết quả theo từng quy tắc và bằng chứng Stellar nếu có. Khi thiếu dữ liệu bắt buộc, hệ thống có thể yêu cầu tra cứu và xét duyệt vòng hai.
4. Tổ chức cho vay xử lý hồ sơ được bàn giao. Người vay xác nhận điều khoản trên iOS, sau đó theo dõi giải ngân mô phỏng, lịch trả nợ và thanh toán.

## Kiến trúc

| Thành phần | Vai trò |
| --- | --- |
| [Web](apps/web) | Danh mục gói vay, cổng Admin và tổ chức cho vay, Workflow Visualizer |
| [iOS](apps/ios) | Định danh, liên kết ngân hàng mẫu, FTS, hồ sơ và khoản vay |
| [Backend](services/api) và [Supabase](supabase) | Xác thực, phân quyền, API v2, bản chụp dữ liệu, phiên bản chính sách và vòng đời hồ sơ |
| [Soroban và Stellar](blockchain) | LendingRules thực thi cục bộ hoặc trên Testnet theo phiên bản gói. FinTrust Proof có thể ghi bằng chứng riêng lên Stellar |
| FinTrustAI | Diễn giải báo cáo, so sánh gói và hỗ trợ gợi ý điểm sàn |

FTS dùng thang 100 với bốn thành phần gồm khả năng trả nợ (30%), tích lũy (25%), quỹ dự phòng (25%) và ổn định thu nhập (20%). `PROJECTED_DTI` và `PROJECTED_OBLIGATION` là hai điều kiện riêng trong chính sách gói vay. Hồ sơ chi tiết và dữ liệu tài chính gốc nằm ngoài chuỗi.

## Deploy lên Render

[Dockerfile](Dockerfile) và [Blueprint Render](render.yaml) đóng gói Web production và API v2 thành một Web Service dùng chung URL HTTPS. Chọn nhánh chứa bản phát hành, nhập biến môi trường của Supabase demo và bí mật trong Render, rồi kiểm tra `/api/v2/health` và `/login`. Docker mặc định tắt Ollama. Xem cấu hình trong [hướng dẫn chạy và deploy demo](docs/loan-assessment-remake/RUN_DEMO.md).

## Kiểm thử và tài liệu

```bash
npm run typecheck -w @fintrust/web
npm run test -w @fintrust/web
```

| Tài liệu | Nội dung |
| --- | --- |
| [Chạy demo và deploy](docs/loan-assessment-remake/RUN_DEMO.md) | Cấu hình Supabase, launcher, Render và email |
| [FTS-DEMO-0.2](docs/leader/fintrust-fts-demo-02.md) | Công thức, dữ liệu đầu vào và ngưỡng tính điểm |
| [PROJECTED_DTI](docs/leader/fintrust-projected-dti.md) | DTI dự kiến, phiên bản chính sách và các trường hợp biên |
| [LendingRules](blockchain/lending/docs/RUN.md) | Build và chạy Smart Contract |
| [Báo cáo QA hệ thống](docs/leader/fintrust-full-system-qa-2026-12-14.md) | Kết quả kiểm thử, lỗi đã ghi nhận và các hạng mục cần kiểm tra tiếp |
