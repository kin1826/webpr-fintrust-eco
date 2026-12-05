# Phase 05 · Contract READY cho iOS

`fintrust-v0.2-phase05.1` · [OpenAPI](openapi.yaml) · [Fixture](phase05.fixture.json).

Mọi route dùng Bearer token của Borrower và prefix `/api/v2`. Chủ hồ sơ lấy từ session. Các ví dụ là dữ liệu mô phỏng.

| Route | Cách dùng |
|---|---|
| GET `/borrower/onboarding` | Đọc `identityStatus`, `consentStatus`, `syncStatus` và danh sách tài khoản thuộc mình |
| POST `/borrower/identity/verify` | Gửi `{"scenario":"RETRY"}` để mô phỏng lỗi và nhận `RETRY_REQUIRED` qua HTTP 200. Gửi `PASS` để nhận `VERIFIED`. VERIFIED là trạng thái cuối. Sau PASS, hồ sơ chưa có tài khoản mẫu sẽ nhận một tài khoản mock |
| POST `/borrower/consents` | Ghi `BANK_READ` với `recipientOrganizationId: null`, `policyVersion: "DEMO-1"`, `scopes: ["balances","transactions"]`. Trả consent ID và hạn dùng 30 ngày |
| POST `/borrower/bank-accounts/{id}/link` | Gửi `consentId` và `primary`. Yêu cầu CCCD đã VERIFIED và consent có hiệu lực của chính Borrower. Link và snapshot đồng bộ tức thì trong một giao dịch. `primary: true` chọn tài khoản chính duy nhất. `false` bỏ cờ chính của tài khoản được gửi |
| GET `/borrower/score` | Trả `{"score":null,"readiness":"INSUFFICIENT_DATA","assessedAt":null}` cả trước và sau sync cho đến khi bảng quy đổi FHS được duyệt |

`syncStatus` là `NOT_SYNCED` hoặc `SYNCED`, căn cứ trên snapshot mock của tài khoản đang liên kết. Gói fixture lịch sử có thể đã linked nhưng chưa có snapshot Phase 05. Consent status là `MISSING`, `ACTIVE`, `EXPIRED` hoặc `REVOKED`. iOS tải lại onboarding khi mở màn hình hoặc đổi người. Tài khoản trả ID, nhãn, mask và cờ liên kết. API không trả dữ liệu nguồn tài chính.

Gửi `Idempotency-Key` (1–120 ký tự) cho consent và link. Cùng key và nội dung trả kết quả cũ, riêng link kiểm lại consent trước khi trả replay. Với consent đã hết hạn, gửi key mới để cấp consent mới. Cùng key và nội dung khác trả 409. Retry với key mới vẫn không tạo consent hoặc snapshot trùng. CCCD lặp tự giữ nguyên trạng thái và không tạo thêm tài khoản.

HTTP 401 cho phiên hết hiệu lực, 403 cho vai trò sai, 404 cho ID tài khoản hoặc consent ngoài phạm vi, 422 `PRECONDITION_FAILED` cho CCCD chưa đạt hoặc consent hết hạn, thu hồi, sai loại. Dữ liệu input sai, thiếu key hay policy khác trả 422 `VALIDATION`.
