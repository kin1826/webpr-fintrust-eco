# AUTO-01 · HTTP và inbox

Base URL demo mới `http://127.0.0.1:4021/api/v2/`. Bearer token xác định vai trò và tenant. POST submit và accept yêu cầu `Idempotency-Key`. [Mẫu HTTP từ Soroban WASM local](auto-01.http-samples.json).

## Sự kiện

`GET /inbox` và `PUT /inbox/{id}/read` trả `applicationId` cho mọi mốc. `status` là trạng thái **ở thời điểm phát sự kiện**. Dùng GET hồ sơ để đọc trạng thái hiện hành. `message` có thể hiển thị trực tiếp.

| event | Người nhận | status | message | Điều hướng |
| --- | --- | --- | --- | --- |
| `APPLICATION_ANALYZING` | Borrower | `ANALYZING` | Đã nhận hồ sơ · FinTrust đang phân tích | applicationId |
| `APPLICATION_ANALYZING` | Owner/Manager | `ANALYZING` | Có hồ sơ mới · FinTrust đang phân tích | applicationId |
| `FINTRUST_APPROVED` | Borrower | `FINTRUST_APPROVED` | FinTrust đã tự động duyệt | applicationId |
| `FINTRUST_APPROVED` | Owner/Manager, Admin có scope | `FINTRUST_APPROVED` | Hồ sơ đã được FinTrust duyệt | applicationId |
| `REPORT_READY` | Owner/Manager | DTO báo cáo hiện có | Client dùng nhãn báo cáo hiện có | applicationId, reportId |
| `LOAN_TERMS_READY` | Borrower | `AWAITING_TERMS_ACCEPTANCE` | Điều khoản đã sẵn sàng · Xem và chấp thuận | applicationId |
| `TERMS_ACCEPTED` | Borrower | `ACCEPTED` | Đã chấp thuận điều khoản | applicationId |
| `PAYOUT_PENDING` | Borrower | `PAYOUT_PENDING` | Đang giải ngân | applicationId |
| `PAYOUT_UNKNOWN` | Borrower | `PAYOUT_UNKNOWN` | Đang đối soát | applicationId |
| `PAYOUT_FAILED` | Borrower | `PAYOUT_FAILED` | Giải ngân chưa thành công | applicationId |
| `LOAN_DISBURSED` | Borrower | `DISBURSED` | Khoản vay đã giải ngân | applicationId, loanId |
| `LOAN_DISBURSED` | Owner/Manager | `DISBURSED` | Đã giải ngân tự động | applicationId |

## Đọc trạng thái

- `POST /borrower/applications` trả 201 với `data.id` và `ANALYZING`. Lender Owner/Manager chỉ thấy `AnalysisNotice` trước handoff. Metadata/PDF trả 404. Staff không có ca AUTO được giao.
- Sau PASS, `GET /borrower/applications/{id}`, `GET /lender/applications/{id}` và `GET /admin/applications/{id}` có `adjudication.outcome: CONTRACT_PASS`, FinTrust `APPROVE/CONTRACT_AUTOMATION`, ngân hàng `AGREE/BANK_DELEGATION` và `AWAITING_TERMS_ACCEPTANCE`. Admin có thể đi từ inbox hoặc dashboard tới hồ sơ. Hồ sơ PASS không vào `GET /admin/review-queue`.
- `GET /borrower/applications/{id}/terms` trả `OFFERED`, `ACCEPTED` hoặc `EXPIRED`. `POST /borrower/applications/{id}/terms/accept` nhận `{termsVersionId}`. Nếu mô phỏng đã xác nhận ngay, response có thể đi trực tiếp tới `DISBURSED` và vẫn có cả hai mốc `TERMS_ACCEPTED` và `PAYOUT_PENDING` trong inbox.
- Khi `PAYOUT_UNKNOWN`, giữ gate và trả `receipt: null`. Khi `PAYOUT_FAILED` đã xác nhận, giữ hồ sơ lỗi, trả `receipt: null` và nhả gate. Chỉ `DISBURSED` mới có biên nhận và khoản vay. `GET /borrower/applications/{id}` đọc lại biên nhận. `loanId` trong inbox dẫn tới `GET /borrower/loans/{loanId}`.
- 401 khi thiếu phiên. 403 khi vai trò sai. 404 khi ngoài scope hoặc chưa handoff. 409 khi gửi lại key với body khác, còn hồ sơ mở hoặc thao tác sai trạng thái. Replay cùng key trả cùng applicationId, giữ nguyên danh sách sự kiện và tránh sinh giao dịch thứ hai.
