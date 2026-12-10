# BE-API-FIX · Hợp đồng HTTP lượt 2

Các đường dẫn dưới đây dùng tiền tố `/api/v2` và Bearer token. JSON thành công dùng `{ok:true,data:…}`. DTO chi tiết ở [OpenAPI lending](../../../packages/contracts/v0.2/lending-demo.openapi.yaml), [OpenAPI inbox](../../../packages/contracts/v0.2/openapi.yaml) và [mẫu từ HTTP local](../../../packages/contracts/v0.2/lending-demo.http-samples.json).

| Method và path | Vai trò | Request và response |
| --- | --- | --- |
| GET /lender/dashboard và /lender/dashboard.xlsx | Lender Owner/Manager | `from` bao gồm, `to` loại trừ, theo ngày Việt Nam. Bỏ mỗi đầu mút để lấy toàn bộ về phía đó. Tenant lấy từ phiên. |
| GET /admin/dashboard và /admin/dashboard.xlsx | Platform Admin | Cùng filter, thêm `organizationId` tùy chọn. Excel trả binary XLSX và tên tập tin trong Content-Disposition. |
| GET /borrower/loans | Borrower | Danh sách `Loan`, trạng thái `ACTIVE/SETTLED`. |
| GET /borrower/loans/{id} | Borrower sở hữu | `Loan` ở gốc, kèm bản tương thích `loan` và `installments`. |
| GET /borrower/loans/{id}/installments | Borrower sở hữu | `Installment[]`, `sequence` và `dueOn` kèm alias `installmentNo` và `dueDate`. Trạng thái `DUE/OVERDUE/PAID`. |
| POST /borrower/loans/{id}/installments/{installmentId}/payments | Borrower sở hữu | Body `{}`, Idempotency-Key. Payment ở gốc kèm `payment`, `installment`, `loanStatus`. `PENDING/UNKNOWN/FAILED/SUCCESS`, `MANUAL/AUTOPAY`, receipt khi xác nhận thành công. Thiếu số dư trả `FAILED` và `failureCode: INSUFFICIENT_FUNDS`. |
| GET /borrower/loans/{id}/autopay | Borrower sở hữu | `FREE/PENDING/ACTIVE/CANCELLED`, phí 19000 VND và trạng thái giao dịch phí. |
| POST /borrower/loans/{id}/autopay | Borrower sở hữu | Idempotency-Key và `{"feeVnd":19000,"authorizationVersion":"AUTOPAY-DEMO-1","authorized":true}`. Chấp nhận body cũ `{"authorizationAccepted":true,"feeConfirmed":true}`. |
| POST /borrower/loans/{id}/autopay/cancel | Borrower sở hữu | Body trống hoặc `{}`. Trả trạng thái hiện hành. |
| GET /inbox và PUT /inbox/{id}/read | Người nhận, theo scope của phiên | Nhắc nợ có `event`, `reminderCode`, `businessDay`, `loanId`, `installmentId`. Các event khác giữ DTO hiện hành. |

Dashboard `items` từ hồ sơ đã nộp trong khoảng ngày. `totals` cộng trên chính các dòng đó, kể cả tiền đã giải ngân cho nhóm hồ sơ này. Các nhóm `payouts`, `loans`, `ledger` vẫn dùng ngày xác nhận, ngày mở khoản vay và ngày ghi sổ tương ứng. `borrowerName` dùng nhãn mô phỏng. Workbook có cả số tổng và danh sách cùng scope/filter.

`401 UNAUTHENTICATED` khi cần đăng nhập lại, `403 FORBIDDEN` khi vai trò sai, `404 NOT_FOUND` khi tài nguyên ngoài quyền, `422 VALIDATION` khi input sai, `409 INVALID_STATE/IDEMPOTENCY_CONFLICT` khi trạng thái hoặc key xung đột, và `503 TEMPORARILY_UNAVAILABLE` khi backend chưa phục vụ được. `UNKNOWN` là trạng thái đối soát, không phải HTTP error.

Các mẫu lấy từ smoke có Auth giả lập, PostgreSQL tạm, WASM local và dữ liệu tổng hợp. Các UUID chỉ dùng để kiểm decode. [Lệnh chạy](lending-demo-local.md).


### Terminal AutoPay và payout

Giữ nguyên các trường và enum. POST enable trả trạng thái hiện hành, nên replay cùng key sau hủy trả `CANCELLED`. Lần cấp quyền mới dùng key mới. Nếu phí đã `SUCCESS`, lần cấp lại dùng khoản phí đã ghi nhận. Giữ key khi `feeStatus` là `PENDING` hoặc `UNKNOWN`. Nếu `feeStatus` là `FAILED`, người vay chủ động thử lại bằng key mới, kể cả khi trạng thái ủy quyền vẫn là `PENDING`. Payout `PAYOUT_FAILED` do provider xác nhận giữ kết quả lỗi và đóng hồ sơ để người vay nộp mới. Payout `PAYOUT_UNKNOWN` vẫn giữ gate.

[Mẫu HTTP replay sau hủy và cấp lại](../../../packages/contracts/v0.2/lending-demo.terminal-http-samples.json).
