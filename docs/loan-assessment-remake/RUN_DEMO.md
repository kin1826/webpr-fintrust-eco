# Chạy Web và iOS

Từ thư mục gốc FinTrust trên nhánh `develop`, chạy:

```sh
npm run demo:web-ios
```

Web mở ở `http://127.0.0.1:5178/login`, trỏ tới cùng Backend cổng `4427` với iPhone Simulator. Launcher dùng PostgreSQL và Supabase Auth của dự án demo. Nhấn Ctrl+C để dừng Web và Backend. Tài khoản, hồ sơ và dữ liệu mẫu vẫn ở database.

Thẻ đăng nhập nhanh chỉ hiện với tài khoản đã liên kết Supabase Auth, đang hoạt động và có email khớp sổ mật khẩu local `docs/private/demo-accounts.md`. Tên và email người vay được đối chiếu qua PostgreSQL. Mật khẩu được lấy từ cấu hình local của đội demo. Giữ các file cấu hình riêng trên máy.

## Cấu hình một lần

- `.env` chứa URL Supabase và publishable key. Cấu hình `DATABASE_URL` bằng kết nối của vai trò runtime giới hạn quyền. Có thể lưu riêng trong file được Git bỏ qua `.env.fintrust-runtime.local`. Kết nối dùng cùng dự án Supabase với cấu hình Auth.
- Để cập nhật schema, dùng `node --env-file=.env scripts/migrate-persistent-demo.mjs` để chạy thử và rollback. Sau khi kiểm tra đúng dự án, thêm `--apply` để áp dụng các migration còn thiếu.
- Ollama dùng `gemma2:9b` ở cổng 11434. Tải trước bằng `ollama pull gemma2:9b` nếu máy chưa có model.
- Để bật Testnet, đặt `FINTRUST_BLOCKCHAIN_MODE=testnet`, `FINTRUST_STELLAR_CONTRACT_ID=C...` và `FINTRUST_STELLAR_WRITER_ALIAS=fintrust-demo-writer` trong `.env.fintrust-demo.local`. Launcher đọc khóa ký từ Stellar CLI. Gói vay mới chạy LendingRules trên Soroban cục bộ và nhận hồ sơ từ mọi tài khoản người vay đủ điều kiện. Phiên bản tiếp theo kế thừa môi trường thực thi của gói. Các phiên bản đã chốt giữ phiên bản triển khai được ghim và bằng chứng Stellar vẫn được ghi theo cấu hình FinTrust Proof.

Nếu cần phiên thử dùng một lần, chạy `npm run demo:web-ios -- --temporary`. Phiên này tạo database tạm và dọn dữ liệu khi dừng.

Có thể chọn cổng bằng `FINTRUST_DEMO_API_PORT` và `FINTRUST_DEMO_WEB_PORT`. Nếu máy báo thiếu WASM target, chạy `rustup target add wasm32v1-none` một lần.

## Render

Blueprint ở thư mục gốc deploy một Docker Web Service cho Web v2 và API cùng địa chỉ. Health check gọi `/api/v2/health` và kiểm tra kết nối Supabase. Dùng `DATABASE_URL` của vai trò runtime trong cùng dự án Supabase demo. Nhập các giá trị `sync: false` trong cấu hình bí mật của Render. Giữ `.env`, thông tin tài khoản demo và các khóa riêng ở ngoài Git và Docker image.

Docker image ghim ba bản WASM Soroban theo SHA-256 để policy hiện tại khớp với deployment đã lưu. Cấu hình ban đầu chạy LendingRules cục bộ, giữ email Resend và tắt Ollama. Cần cấu hình signer Testnet riêng trên Render nếu bật ghi bằng chứng Stellar hoặc tiếp tục xử lý hồ sơ đã ghim LendingRules Testnet. Bản deploy này phục vụ API v2, các màn hồi quy `/demo` và `/full-demo` cũ vẫn cần API v1 riêng.

Khi nối Ollama từ Mac, dùng đường kết nối riêng có xác thực. Bắt đầu với một tác vụ inference đồng thời và hàng đợi ngắn ở Backend. Đặt thời hạn chờ riêng cho thao tác tương tác. Nếu Mac mất kết nối, quá hạn hoặc hàng đợi đầy, dùng mẫu báo cáo và so sánh theo quy tắc hiện tại. Trình duyệt chỉ gọi API FinTrust.

### Tra cứu khi nộp hồ sơ vay

- Launcher giữ WASM `FINTRUST_LENDING_WASM` cho hồ sơ cũ và nạp `FINTRUST_LENDING_LOOKUP_WASM` cho hồ sơ có hai vòng tra cứu. Để dùng WASM riêng, đặt đường dẫn tuyệt đối trong môi trường chạy. Nguồn tra cứu là dữ liệu ngân hàng mô phỏng theo từng tổ chức.
- Khi người vay nộp hồ sơ, mở **Thông báo** trên iOS để cấp quyền nếu có ngân hàng nguồn đủ điều kiện. Mở chi tiết hồ sơ để theo dõi FTS và kết quả từng vòng. Admin xem và tạo yêu cầu tại **Tra cứu & Xác minh**.
- Khi bật Stellar Testnet, bằng chứng từng vòng sử dụng mã tham chiếu và digest. Tài liệu tra cứu, dữ liệu ngân hàng và FTS chi tiết nằm trong dữ liệu off-chain.

### Đăng ký tổ chức và xác thực email

- Migration `202612120001_v02_lender_onboarding.sql` tạo dữ liệu OTP, bản nháp, hồ sơ đã nộp và tài liệu pháp lý riêng tư. Dùng lệnh kiểm tra migration ở trên trước khi áp dụng vào Supabase demo.
- Để gửi email thật, thêm `EMAIL_PROVIDER=resend`, `EMAIL_FROM` thuộc domain đã xác minh, `RESEND_API_KEY` và `OTP_SECRET` vào cấu hình Backend. Tạo secret riêng bằng `openssl rand -hex 32`. Sau đó khởi động lại Backend.
- Trên Web mở `/register`, tạo tài khoản bằng email truy cập được, nhập OTP, lưu thông tin tổ chức và người đại diện, tải các giấy tờ và gửi hồ sơ. Trong Admin mở **Tổ chức → Xác minh đăng ký đối tác** để duyệt, yêu cầu bổ sung hoặc từ chối. Owner có thể đăng nhập lại để theo dõi hoặc tiếp tục lưu bản nháp.
- Kiểm thử với PostgreSQL cục bộ và email giả lập bằng `PG_BIN="$(brew --prefix postgresql@16)/bin" npm run smoke:auth:v02`.
- Khi tích hợp iOS ở đợt sau, tái sử dụng `createEmailOtp` với mục đích riêng và callback cập nhật trạng thái email của Borrower trong cùng giao dịch tiêu thụ OTP.

**Checkpoint OTP:** Migration onboarding đã áp dụng trên Supabase demo. OTP đã qua smoke test với email giả lập. Gửi email thật đang chờ cấu hình `EMAIL_PROVIDER=resend`, `EMAIL_FROM` trên domain đã xác minh, `RESEND_API_KEY` và `OTP_SECRET`. Khi quay lại, khởi động lại Backend rồi kiểm tra việc nhận, gửi lại và xác thực mã bằng hộp thư thử nghiệm.
