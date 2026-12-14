# OL-API · Backend OL-01 và OL-02

- [OpenAPI so sánh và PDF](../../../packages/contracts/v0.2/ollama.openapi.yaml)
- [OpenAPI submit và báo cáo](../../../packages/contracts/v0.2/lending-demo.openapi.yaml)
- [Fixture với dữ liệu giả](../../../packages/contracts/v0.2/ollama.fixture.json)

## Web và iOS

Base URL local `http://127.0.0.1:4022/api/v2/`. Tài khoản và ID gói cho phiên chạy nằm trong file `ui-session.json` có quyền 0600 do harness in đường dẫn. Hai gói có thể chọn trực tiếp từ `GET /public/packages`.

`POST /public/packages/compare` nhận 2–3 UUID công khai khác nhau. Trả các gói theo đúng thứ tự cùng `explanation` và `source`. Dùng `RULE_BASED` khi Ollama tắt, quá hạn hoặc trả sai JSON. Số lượng, kiểu hoặc ID trùng trả 400. Gói ngoài catalog trả 404.

`POST /borrower/applications` nhận `loanProfile.fields` tùy chọn. Khi có profile, gửi `borrower_confirmed: true`. Gửi ngày dạng `dd/mm/yyyy`, tiền là chuỗi VND nguyên không phân cách, checkbox là boolean. Để trống trường text tùy chọn hoặc bỏ trường. Chọn tối đa một checkbox mỗi nhóm. Chỉ khai thông tin vợ/chồng khi đã chọn đã kết hôn. Dòng nợ cần tổ chức và số dư. Ngày hết hạn hợp đồng cần loại hợp đồng có thời hạn hoặc lựa chọn khác. Các trường gói, số tiền, kỳ hạn, lãi suất, tài khoản nhận đã che, mã và metadata xác nhận do Backend điền. Request cũ có thể bỏ toàn bộ `loanProfile`. Lỗi dữ liệu trả 422 `VALIDATION`. Replay giữ cùng key và dữ liệu chuẩn hóa, đổi trường với key cũ trả 409 `IDEMPOTENCY_CONFLICT`.

`GET /{borrower|admin|lender}/applications/{id}/loan-application/pdf` dùng Bearer auth. Trả `application/pdf` với `Cache-Control: private, no-store`. Thêm `?download=true` để tải. Hồ sơ cũ thiếu snapshot, khác người vay/tenant hoặc chưa handoff trả 404. Dùng PDF xét duyệt hiện có khi hiển thị báo cáo thẩm định. Admin vẫn phải xác nhận đã xem đúng phiên bản trước quyết định. Quyết định ngoại lệ tạo phiên bản kết quả với nguồn `FINTRUST_ADMIN` và giữ phiên bản đã xem. Báo cáo mới dùng Unicode và số liệu được chốt khi đánh giá. Sau handoff, lender đọc phiên bản hiện hành và xác nhận đã xem phiên bản đó.

## Cấu hình và lệnh kiểm

Áp migration `202612110001_lending_loan_profile.sql` sau nhóm migration lending tới `013`. Chạy `npm ci` tại root. `FINTRUST_PDF_FONT_PATH` trỏ tới TTF hỗ trợ tiếng Việt, mặc định dùng Arial hệ thống trên macOS.

`FINTRUST_OLLAMA_ENABLED=1` bật so sánh, gợi ý sàn local khi không có cấu hình riêng và diễn giải khi Admin gọi phát hành lại báo cáo đang chờ duyệt. HTTP provider local là `http://127.0.0.1:11434/v1/chat/completions` với `gemma2:9b` và timeout 45 giây. Provider sàn HTTPS đã cấu hình vẫn dùng timeout 5 giây. Lỗi gợi ý sàn cho phép nhập tay. Báo cáo tự động dùng diễn giải theo mã lý do và không phụ thuộc Ollama. Bản phát hành lại chỉ gửi điểm, ngưỡng, kết quả và mã lý do. Ollama chỉ đóng góp trường diễn giải.

```sh
node --test services/api/test/ollama-loan-pdf.test.mjs services/api/test/lender-floor-v04.test.mjs
PG_BIN=/opt/homebrew/opt/postgresql@16/bin bash services/api/test/smoke-lending-postgres-demo.sh

# Đặt BC_DIR tới blockchain/ trong worktree Blockchain có WASM và runner local.
PG_BIN=/opt/homebrew/opt/postgresql@16/bin \
FINTRUST_LENDING_SMOKE_PG_PORT=55471 FINTRUST_LENDING_UI_PORT=4022 FINTRUST_LENDING_KEEP_UI=1 \
FINTRUST_RUN_LENDING_REVIEW_SMOKE=1 FINTRUST_LENDING_MODE=soroban-local \
FINTRUST_LENDING_RUNNER="$BC_DIR/target/debug/fintrust-lending-local" \
FINTRUST_LENDING_WASM="$BC_DIR/target/wasm32v1-none/release/fintrust_lending.wasm" \
node scripts/smoke-auth-v02.mjs
```

Chạy lệnh HTTP với `FINTRUST_OLLAMA_ENABLED=1` để kiểm model. Phiên demo giữ API cho tới Ctrl+C. Nếu cổng đang dùng, dừng phiên smoke cũ hoặc chọn cổng khác.

## Kết quả local

- Test tập trung 6/6. Kiểm PDF với FTS 70/sàn 70 và dòng tiền 59/ngưỡng 60, mã CASH_FLOW, nguồn đánh giá CONTRACT và nguồn duyệt ngoại lệ FINTRUST_ADMIN.
- Soroban WASM checker 32 chuỗi, 62 lời gọi, gồm ngưỡng CASH_FLOW. Smoke HTTP tắt Ollama qua Phase 04–07, TH1–TH3 và OL-02. So sánh trả RULE_BASED. Profile hợp lệ, sai kiểu, trường Backend bị giả mạo, replay, snapshot cũ, quyền trước/sau handoff và chéo tenant đều được kiểm.
- Smoke HTTP bật Ollama qua cùng luồng. So sánh và phát hành lại báo cáo trả AI_PROVIDER. Kiểm FTS floor riêng qua HTTP trả 200, điểm 70, fingerprint hợp lệ sau 5,056 giây. Lần probe đầu module Ollama trả JSON hợp lệ sau 11,980 giây với dữ kiện giả. Đây là thời gian end-to-end lần gọi đầu trong phiên kiểm, không có số riêng cho tải weights.
- Đã mở cả 3 trang đề nghị vay và 1 trang báo cáo render bằng Poppler. Test đọc lại giá trị AcroForm tiếng Việt. UI tích hợp Web/iOS giao lượt sau.
