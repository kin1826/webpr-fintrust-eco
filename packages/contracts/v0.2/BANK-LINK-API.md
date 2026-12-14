# API v2 · Liên kết ngân hàng mô phỏng

Hợp đồng `fintrust-bank-link-v1`. Dùng prefix `/api/v2` và Bearer token của `BORROWER`. Mọi thành công trả 200 với `{"ok":true,"data":…}`. Body dùng JSON.

| Method và path | Body | `data` |
| --- | --- | --- |
| GET `/borrower/banks` | — | `{banks: Bank[]}` |
| GET `/borrower/bank-link` | — | `{status, link, pendingSession}` |
| POST `/borrower/bank-link/sessions` | `{"bankCode":"BIDV","accountNumber":"0000000001"}` | Session |
| GET `/borrower/bank-link/sessions/{id}` | — | Session do người vay sở hữu |
| POST `/borrower/bank-link/sessions/{id}/confirm` | `{"accepted":true,"consentPolicyVersion":"FINTRUST-BANK-DEMO-2"}` | Link |
| POST `/borrower/bank-link/sessions/{id}/cancel` | Rỗng hoặc `{}` | Session |
| POST `/borrower/bank-link/links/{id}/cancel` | Rỗng hoặc `{}` | Link đã thu hồi |

## Danh mục và kiểm tra

`Bank` có `code`, `name`, `simulation: true`, và `sampleAccounts` là danh sách `{accountNumber, scenarioCode, label}`. iOS có thể tìm theo code/tên và dùng `accountNumber` cho nút điền mẫu. Số là chuỗi 10 chữ số. BIDV `0000000001` ánh xạ VN01 (điểm 84 theo model demo), BIDV `0000000003` ánh xạ VN03 (điểm thấp) và OCB `0000000005` ánh xạ VN05 (thiếu dữ liệu). Không ghi số tài khoản đầy đủ vào phiên, liên kết hoặc nhật ký. Danh mục chỉ trả số mẫu công khai từ seed.

Ví dụ `data` khi kiểm tra thành công:

```json
{
  "id": "b0febd42-f735-45b9-b9c8-f542f8cb62bb",
  "status": "PENDING",
  "bankCode": "BIDV",
  "bankName": "BIDV",
  "accountMask": "****0001",
  "expiresAt": "2026-12-09T15:00:00.000Z",
  "simulation": true,
  "consent": {
    "policyVersion": "FINTRUST-BANK-DEMO-2",
    "durationDays": 30,
    "scopes": ["monthlyEssentialExpenseVnd","hasDebt","outstandingDebtVnd","remainingDebtMonths","monthlyIncomeHistoryVnd","monthlyExpenseExcludingDebtVnd","reserveBalanceVnd","monthlyDebtPaymentVnd"],
    "purpose": "Tính điểm sức khỏe tài chính mô phỏng",
    "access": "FinTrust xử lý dữ liệu mẫu. Đối tác xem kết quả theo quyền chia sẻ của từng hồ sơ vay.",
    "revocation": "Hủy liên kết trong Tài khoản để ngừng sử dụng nguồn dữ liệu này."
  },
  "link": null
}
```

Phiên có hạn 15 phút. Tạo lại cùng ngân hàng/số mẫu khi phiên còn chờ sẽ trả phiên hiện tại. Phiên mang trạng thái `PENDING`, `CONFIRMED`, `CANCELLED`, hoặc `EXPIRED`. Xác nhận cần CCCD đã xác minh, đúng phiên, đúng policy và người dùng đồng ý rõ ràng. Hủy phiên đang chờ cho phép bắt đầu lại. Phiên thuộc người khác trả 404.

## Liên kết và trạng thái

Ví dụ `data` trả từ confirm hoặc `link` trong trạng thái:

```json
{
  "id": "39748ae6-66e6-44b7-bd2a-00c1a7928023",
  "status": "LINKED",
  "bankCode": "BIDV",
  "bankName": "BIDV",
  "accountMask": "****0001",
  "payoutAccountId": "080f8bdc-6a9d-4704-89a5-a68012345bce",
  "consentId": "ad1436c1-27ef-4e17-962f-25d15800b3a1",
  "snapshotId": "ecffe5e1-e910-4edb-9ca7-738ba81961ba",
  "linkedAt": "2026-12-09T14:46:03.000Z",
  "consentExpiresAt": "2027-01-08T14:46:03.000Z",
  "simulation": true
}
```

`GET /borrower/bank-link` trả `status` là `NOT_LINKED`, `LINKED`, `CANCELLED` hoặc `EXPIRED`, cùng liên kết mới nhất và phiên chờ mới nhất nếu có. `link` hoặc `pendingSession` có thể là `null`. Xác nhận trả chính liên kết và phiên đã xác nhận chứa nó trong `session.link`. Retry confirm cùng phiên giữ nguyên ID, consent và snapshot, kể cả khi liên kết sau đó bị thu hồi. Xác nhận phiên khác cho cùng tài khoản còn hiệu lực dùng lại liên kết hiện tại. Chỉ một liên kết mẫu có hiệu lực mỗi lần. Người vay hủy liên kết hiện tại trước khi chuyển sang tài khoản mẫu khác. Hủy link có thể gửi lại an toàn, thu hồi consent và giữ snapshot lịch sử. Consent hết hạn chặn phép tính mới. Liên kết lại sau khi hủy/hết hạn tạo consent và snapshot mới từ cùng kịch bản đã ghim theo ánh xạ. Bản seed mới áp dụng qua ánh xạ mới và chỉ ảnh hưởng tới các lần liên kết mới dùng ánh xạ đó.

`id` là mã liên kết dùng khi hủy. `payoutAccountId` là mã tài khoản nhận tiền dùng khi nộp hồ sơ vay. `consentId` là mã chấp thuận truy cập dữ liệu.

## Lỗi

Envelope ví dụ `{"ok":false,"error":{"code":"SAMPLE_ACCOUNT_NOT_FOUND","message":"Số tài khoản mẫu không khớp với ngân hàng đã chọn."}}`.

| HTTP | Mã | Điều kiện |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | Thiếu token hoặc phiên đăng nhập hết hiệu lực |
| 403 | `FORBIDDEN` | Vai trò khác người vay |
| 404 | `NOT_FOUND` | ID sai, không tồn tại hoặc thuộc người khác |
| 409 | `BANK_LINK_SESSION_EXPIRED` | Phiên chờ đã hết hạn |
| 409 | `BANK_LINK_ACTIVE` | Cần hủy liên kết đang hoạt động trước khi đổi tài khoản |
| 409 | `CONSENT_POLICY_STALE` | Policy gửi lên khác policy đang áp dụng |
| 409 | `INVALID_STATE` | Xác nhận phiên đã hủy, hoặc hủy phiên đã xác nhận |
| 422 | `SAMPLE_ACCOUNT_NOT_FOUND` | Ngân hàng hoặc số mẫu không khớp |
| 422 | `VALIDATION` | Body, kiểu số tài khoản hoặc cờ đồng ý sai |
| 422 | `PRECONDITION_FAILED` | CCCD chưa xác minh khi tạo hoặc xác nhận phiên |
| 429 | `RATE_LIMITED` | Giới hạn từ dịch vụ xác thực |
| 503 | `TEMPORARILY_UNAVAILABLE` | Runtime hoặc dịch vụ xác thực chưa sẵn sàng |

Liên kết tạo snapshot tài chính riêng, để người vay chủ động bấm Tính điểm. GET score không kích hoạt phép tính.
