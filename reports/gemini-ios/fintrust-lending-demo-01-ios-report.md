# FinTrust · Báo cáo bàn giao iOS (`fintrust-lending-demo-01`)

- **Run**: `fintrust-lending-demo-01` · **Contract**: `lending-demo-api-v1` (đối chiếu `BE-01` `34277fa`, `BC-03` `2fb6bf3`, `ACK BC-03` `fa40090`, `BE-03` `9a1f2bc`)
- **Worktree**: `fintrust-worktree-gemini-ios` · **Nhánh**: `feat/lending-demo-ios` (trên baseline `6ee7f27`)
- **Scheme**: `FinTrust` · **Simulator**: `iPhone 17` (`04AC6403-01DA-4988-BF3B-1795CE0226A7`, `iOS 26.5`)
- **Phạm vi file**: Chỉ sửa `apps/ios/` và thêm báo cáo này trong `reports/gemini-ios/`. Giữ nguyên luồng xác minh CCCD 2 mặt và liên kết ngân hàng mẫu v0.4.

## 1. Tóm tắt triển khai theo phase

### IOS-01 · FHS tổng, cảnh báo dưới sàn, nộp/retry an toàn, 409 & trạng thái hồ sơ
- **FHS tổng**: giữ nguyên giao diện chỉ hiển thị điểm tổng FHS (`0–100`) và trạng thái thiếu dữ liệu (`INSUFFICIENT_DATA`), decode thêm `borrowerRevision` (optional) từ `GET /borrower/score`, không hiển thị điểm thành phần nội bộ cho người vay.
- **Advisory Eligibility & cảnh báo dưới sàn**: nối `GET /borrower/application-eligibility?packageVersionId=...`; khi điểm dưới sàn vẫn cho phép nộp và hiển thị cảnh báo *“Điểm hiện tại dưới ngưỡng của gói. Bạn vẫn có thể gửi hồ sơ để được xét duyệt thủ công.”*.
- **Idempotency & 409 `APPLICATION_IN_PROGRESS`**: giữ ổn định `Idempotency-Key` (`requestId`) qua các lần retry cùng thao tác; khi server trả `409 APPLICATION_IN_PROGRESS`, hiển thị đúng thông điệp **“Bạn đang có gói vay cần xử lý, vui lòng đợi”** kèm nút **Xem hồ sơ đang xử lý** điều hướng thẳng sang tab Hồ sơ.
- **Trạng thái & lý do phù hợp quyền**: decode additive các trường `adjudication` (`QUEUED`/`EVALUATING`/`DATA_REQUIRED`/`RPC_RETRY`/`REPORT_PENDING`/`COMPLETE`), `decisions` (`fintrust`/`bank`), `disbursementMode`, `payout`, `loanId`, `updatedAt`. Hiển thị gợi ý trạng thái đang xử lý có thể phục hồi (`DATA_REQUIRED`, `RPC_RETRY`, `REPORT_PENDING`), lý do từ chối công khai `publicReason` phù hợp quyền người vay, và tự động đồng bộ lại FHS + khoản vay khi hồ sơ ở trạng thái `DISBURSED`.

### IOS-02 · Điều khoản, tiền về mô phỏng, khoản vay, lịch trả, trả thủ công, AutoPay 19.000 ₫ & thông báo
- **Điều khoản & giải ngân mô phỏng**: nối `GET /borrower/applications/{id}/terms`, `POST /borrower/applications/{id}/terms/accept` (hỗ trợ cả `PAYOUT_PENDING`/`PAYOUT_UNKNOWN` khi `receipt: null`, cũng như `DISBURSED` mở thẳng sang màn khoản vay).
- **Màn khoản vay & lịch trả ([LoanDetailView.swift](../../apps/ios/FinTrust/Features/Loans/LoanDetailView.swift))**:
  - Tổng quan khoản vay (`GET /borrower/loans`, `GET /borrower/loans/{id}`): trạng thái `ACTIVE`/`SETTLED`, số tiền giải ngân, dư nợ gốc còn lại, ngày đến hạn kế tiếp, nhãn **Tiền về mô phỏng**.
  - **So sánh Free & AutoPay (19.000 ₫)**:
    - **Gói Free**: trả thủ công, nhắc lịch **3 ngày / 1 ngày** và **trễ hạn**.
    - **AutoPay**: thu phí **19.000 ₫ một lần duy nhất** cho toàn kỳ hạn một khoản vay (`POST /borrower/loans/{id}/autopay` với `feeVnd: 19000`, `authorizationVersion: "AUTOPAY-DEMO-1"`, `authorized: true` + `Idempotency-Key`), nhắc lịch **10 / 5 / 3 / 1 ngày**, cảnh báo **thiếu số dư** và trễ hạn; hỗ trợ hủy ủy quyền (`POST /borrower/loans/{id}/autopay/cancel`).
  - **Lịch trả nợ & thanh toán thủ công** (`GET /borrower/loans/{id}/installments`, `POST /borrower/loans/{id}/installments/{installmentId}/payments`): dùng trạng thái đến hạn (`DUE`), quá hạn (`OVERDUE`), đã thanh toán (`PAID`) từ Backend; giữ `Idempotency-Key` theo từng kỳ; chỉ đổi sang `Đã thanh toán` kèm **Biên nhận thanh toán (mô phỏng)** sau khi API xác nhận `SUCCESS`, giữ trạng thái `PENDING`/`UNKNOWN`/`FAILED` khi chưa chốt.
- **Thông báo đúng kỳ & deep-link**: mở rộng `V2InboxItem` hỗ trợ các sự kiện nhắc Free (`3D`, `1D`, `OVERDUE`), AutoPay (`10D`, `5D`, `3D`, `1D`, `INSUFFICIENT_BALANCE`, `ACTIVATED`, `CANCELLED`, `PAYMENT_SUCCEEDED`, `PAYMENT_FAILED`); chạm thông báo trong `NotificationInboxSheet` điều hướng trực tiếp sang đúng khoản vay và cuộn tới đúng kỳ (`LoanRoute(loanId, highlightedInstallmentId)`).

### IOS-03 · Build/Test Simulator, quyền, truy cập & ranh giới live/fixture
- **Cô lập phiên & đăng nhập lại**: `wipeLocalSessionAndCaches` xóa sạch `borrowerLoans`, `installmentsByLoanId`, `autopayByLoanId` khi đăng xuất/đổi người vay.
- **Khả năng truy cập**: hỗ trợ VoiceOver, Dynamic Type (nút ~44–46 pt tự giãn), Reduce Motion (cuộn không hiệu ứng khi Reduce Motion bật).
- **Build Release**: biên dịch sạch (`CODE_SIGNING_ALLOWED=NO`), không lộ tài khoản mẫu hay fixture vào bản Release.

## 2. Lệnh & kết quả kiểm thử

| Hạng mục | Lệnh chạy | Nguồn dữ liệu | Kết quả |
| --- | --- | --- | --- |
| Danh sách scheme | `xcodebuild -list -project apps/ios/FinTrust.xcodeproj` | Repo | PASS (`FinTrust`, `FinTrustTests`, `FinTrustUITests`) |
| Unit tests (35 test) | `xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination "platform=iOS Simulator,id=04AC6403-01DA-4988-BF3B-1795CE0226A7" -derivedDataPath /tmp/ft-lending-dd -only-testing:FinTrustTests` | Contract mocks (`lending-demo-api-v1`) | **35/35 PASS** (gồm `lendingDemoIOS01...` và `lendingDemoIOS02...`) |
| UI test IOS-02 Simulator | `xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination "platform=iOS Simulator,id=04AC6403-01DA-4988-BF3B-1795CE0226A7" -derivedDataPath /tmp/ft-lending-dd -only-testing:FinTrustUITests/FinTrustUITests/testLendingDemoIOS02PreviewLoansManualPaymentAndAutopay19000 -resultBundlePath /tmp/ft-lending-ios02-ui.xcresult` | Preview fixture (`--preview`) | **1/1 PASS** (40.7s) |
| Release build | `xcodebuild build -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -configuration Release -destination "generic/platform=iOS Simulator" -derivedDataPath /tmp/ft-lending-rel-dd CODE_SIGNING_ALLOWED=NO` | Release config | **BUILD SUCCEEDED** |

## 3. Bằng chứng ảnh chụp Simulator (`iPhone 17` · `iOS 26.5`)
- `/tmp/ft-lending-ios02-screenshots/lending-ios02-01-applications-and-loan.png` — Tab Hồ sơ hiển thị đồng thời **Khoản vay đang hoạt động** (`10.000.000 ₫`, `Miễn phí · Trả thủ công`) và hồ sơ **Đang phân tích**.
- `/tmp/ft-lending-ios02-screenshots/lending-ios02-02-loan-free-vs-autopay.png` — Màn **Khoản vay & Lịch trả** hiển thị nhãn **Tiền về mô phỏng**, dư nợ gốc và thẻ **So sánh Free & AutoPay**.
- `/tmp/ft-lending-ios02-screenshots/lending-ios02-03-autopay-active.png` — Đăng ký thành công **AutoPay 19.000 ₫ trọn kỳ hạn một khoản**, hiện trạng thái phí, thời điểm ủy quyền và nút **Hủy ủy quyền AutoPay**.
- `/tmp/ft-lending-ios02-screenshots/lending-ios02-04-installment-paid-receipt.png` — Thanh toán thủ công thành công **Kỳ 2**, hiển thị **Biên nhận thanh toán (mô phỏng)** (`DEMO-RCPT-2-IOS-PA`) và trạng thái **Đến hạn** ở Kỳ 3.

## 4. Ranh giới live / fixture & blocker còn lại
- **Phần đã nối sẵn HTTP client `lending-demo-api-v1` và kiểm tự động bằng contract mock + Preview fixture**: toàn bộ IOS-01 (`GET /borrower/application-eligibility`, `POST /borrower/applications`, `409 APPLICATION_IN_PROGRESS`, `adjudication`/`decisions`/`payout`/`loanId`) và IOS-02 (`GET/POST .../terms`, `GET /borrower/loans*`, `POST .../payments`, `GET/POST .../autopay*`, `/inbox` deep-link).
- **Blocker cho test tích hợp live chéo với Web (IOS-03)**:
  1. Chưa có tín hiệu `READY BE-04` (terms/disbursement/payout) và `READY BE-05` (loans/installments/AutoPay/reminders) từ Backend trong `mes.md`.
  2. Chưa có runtime API live dùng chung (`http://127.0.0.1:4020/api/v2`) được Backend bật sẵn để nộp một `applicationId` live từ Simulator iOS và đối chiếu chéo sang Web Admin/Lender (`http://127.0.0.1:5184/`).
  - Ngay khi Backend bật runtime dùng chung và phát `READY BE-04`/`BE-05`, iOS chỉ cần trỏ `FINTRUST_API_BASE_URL` tới URL đó để chạy test chéo `applicationId`, giải ngân, trả nợ, AutoPay và vay lại sau cập nhật FHS.

---

## 5. Cập nhật sửa lượt 2 (`IOS-FIX` · đối chiếu `READY BE-API-FIX` `b5fce98`)

- **Đối chiếu hợp đồng chốt**: Đã đối chiếu [lending-demo-http-handoff.md](../../../fintrust-worktree-codex/services/api/docs/lending-demo-http-handoff.md) và [lending-demo.http-samples.json](../../../fintrust-worktree-codex/packages/contracts/v0.2/lending-demo.http-samples.json) (`b5fce98`), ghi `ACK BE-API-FIX` trong `mes.md`.
- **Thay đổi trong `apps/ios/`**:
  - `FinTrustModels.swift` & `AppState.swift`:
    - Thêm `BorrowerLoanDetailEnvelopeDTO` decode được cả `{loan, installments}` lẫn root `Loan` (cập nhật luôn `installmentsByLoanId` khi có `installments` đi kèm).
    - `BorrowerLoanDTO` hỗ trợ cả `amountVnd`/`principalVnd`, `nextDueOn`/`nextDueDate`, cộng thêm `termMonths`, `annualInterestPct`, `installmentCount`, `paidCount`.
    - `LoanInstallmentDTO` hỗ trợ cả `sequence`/`installmentNo`, `dueOn`/`dueDate`, `overdueDays`, `paidAmountVnd`.
    - `InstallmentPaymentResponseEnvelopeDTO` & `InstallmentPaymentDTO` hỗ trợ cả envelope `{payment, installment, loanStatus}` lẫn root, `method`/`kind`, `failureCode` (`INSUFFICIENT_FUNDS`) và `PENDING`/`UNKNOWN`/`FAILED`/`INSUFFICIENT_FUNDS`/`SUCCESS`.
    - `LoanAutopayDTO` & `AutopayFeeStatus` hỗ trợ `INSUFFICIENT_FUNDS` và `cancelledAt`; body `POST /borrower/loans/{id}/autopay` gửi đúng `{"feeVnd": 19000, "authorizationVersion": "AUTOPAY-DEMO-1", "authorized": true}` kèm `Idempotency-Key` khớp 100% `BE-API-FIX`.
    - `V2InboxItem` decode `reminderCode`, `businessDay`, map thêm `LOAN_DISBURSED`, `LOAN_TERMS_READY`, `FINTRUST_APPROVED`, `LOAN_PAYMENT_SUCCEEDED`, `AUTOPAY_DUE`, giữ fallback gọn cho loại thông báo chưa biết, đồng thời giữ nguyên `loanId`/`installmentId` để mở đúng khoản vay & kỳ trả.
  - `LoanDetailView.swift`: hiển thị số ngày quá hạn (`overdueDays`), phân biệt rõ `PENDING` / `UNKNOWN` / `FAILED` / `INSUFFICIENT_FUNDS` (kiểm cả `failureCode == "INSUFFICIENT_FUNDS"`) với `SUCCESS` (không tự đánh `PAID` khi chưa có xác nhận `SUCCESS`), và giữ nguyên `Idempotency-Key` qua các lần retry cùng kỳ.
- **Kiểm thử lượt 2**:
  - `FinTrustTests`: **37/37 PASS** (bổ sung `lendingDemoRound2EnvelopeInstallmentNoPaymentStatesAndUnknownInboxEvents` và `lendingDemoDecodesRealBackendBEAPIFixHttpSamples` decode trực tiếp các sample HTTP thật của `b5fce98`).
  - `FinTrustUITests/testLendingDemoIOS02PreviewLoansManualPaymentAndAutopay19000`: **1/1 PASS** (Preview fixture trên `iPhone 17` · `iOS 26.5`).
  - `xcodebuild build -configuration Release -destination "generic/platform=iOS Simulator" CODE_SIGNING_ALLOWED=NO`: **BUILD SUCCEEDED**.
- **Phân biệt bằng chứng live vs preview & blocker test chung**:
  - **Đã xác minh trên sample HTTP thật (`b5fce98`) & Preview Simulator**: toàn bộ decode DTO, luồng retry/idempotency, `PENDING`/`UNKNOWN`/`FAILED`/`INSUFFICIENT_FUNDS`, AutoPay `19.000 ₫`, inbox deep-link và Release build.
  - **Chưa có bằng chứng live Simulator end-to-end với Web**: hiện chưa có `READY BE-FIX` và chưa có tiến trình runtime API live dùng chung (`http://127.0.0.1:4020/api/v2`) từ Backend để nộp 1 `applicationId` live từ Simulator và đối chiếu chéo với Web (`http://127.0.0.1:5184/`). Sẵn sàng chạy ngay khi Backend phát `READY BE-FIX` kèm base URL runtime.

---

## 6. Cập nhật vòng đời Idempotency-Key & nộp hồ sơ live (`IOS-TERMINAL-FIX` · đối chiếu `READY BE-TERMINAL-FIX` `938eb6b0`)

- **Vòng đời `Idempotency-Key` ([LoanDetailView.swift](../../apps/ios/FinTrust/Features/Loans/LoanDetailView.swift))**:
  - Tách `LendingIdempotencyKeyStore` quản lý riêng khóa cho trả tay (`paymentKey(for:)`) và đăng ký/cấp quyền AutoPay (`autopayRegisterKey(for:)`):
    - **Giữ nguyên key** khi đang gửi, mất phản hồi/lỗi mạng/5xx, hoặc Backend trả `PENDING` / `UNKNOWN`.
    - **Đổi key mới** khi Backend xác nhận thất bại terminal (`FAILED`, `INSUFFICIENT_FUNDS`) và người vay bấm thử lại, sau `SUCCESS`, hoặc ngay sau khi hủy AutoPay thành công (`CANCELLED`) cho lần cấp quyền mới.
  - Khi phí AutoPay trả thất bại terminal (`feeStatus` là `FAILED` hoặc `INSUFFICIENT_FUNDS`), mở lại nút **Thử đăng ký AutoPay lại (19.000 ₫)** với key mới thay vì giữ banner chờ.
- **Kiểm thử**:
  - `FinTrustTests`: **38/38 PASS**, gồm `lendingIdempotencyKeyLifecycleForManualPayAndAutopay()` kiểm đủ chuỗi mất phản hồi / `PENDING` / `UNKNOWN` (giữ key) → `FAILED` / `INSUFFICIENT_FUNDS` / `SUCCESS` / `CANCELLED` (đổi key mới).
  - `Release build`: **BUILD SUCCEEDED**.
  - **Simulator live trên API dùng chung `http://127.0.0.1:4020/api/v2/`** (`iPhone 17`, `iOS 26.5`):
    - Lệnh: `TEST_RUNNER_FINTRUST_UI_V04_POLISH=1 TEST_RUNNER_FINTRUST_TARGET_PACKAGE_ID="48eaaa92-0cc1-4f9e-95bd-4004cab2dde8" TEST_RUNNER_FINTRUST_API_BASE_URL="http://127.0.0.1:4020/api/v2/" xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust -destination "platform=iOS Simulator,id=04AC6403-01DA-4988-BF3B-1795CE0226A7" -derivedDataPath /tmp/ft-lending-dd -only-testing:FinTrustUITests/FinTrustUITests/testV04PolishAccountEmeraldFhs32And84AndManualReviewSubmit -resultBundlePath /tmp/ft-lending-live-4020.xcresult`
    - Kết quả: **1/1 PASS** (115.6s).
    - **Application ID live bàn giao cho Web đối chiếu**: `bc8e271b-45b5-4336-8406-bb9b64b3b066` (gói `QA reviewed TH1` `48eaaa92-0cc1-4f9e-95bd-4004cab2dde8`, version `e8c559fc-a0eb-49f5-9210-d676d9e44d2d`, tài khoản nhận `BIDV (****0003)`, điểm FHS `32`, trạng thái `ANALYZING`, `BELOW_FLOOR`).
    - Ảnh bằng chứng: `/tmp/ft-live-4020-shots/live-4020-submitted.png`.

---

## 7. Chuẩn bị luồng `AUTO-01` (`feat/lending-demo-ios`, chờ `READY AUTO-01-API` cho lượt live)

- **Thay đổi trong `apps/ios/`**:
  - `ApplicationConfirmationView.swift`: sau khi nộp thành công hồ sơ ở trạng thái `ANALYZING`/`SUBMITTED`, hiển thị đúng thông điệp **“Đã nhận hồ sơ · FinTrust đang phân tích”** và giữ nguyên `Idempotency-Key` (`requestId`) khi mạng lỗi/retry.
  - `ApplicationDetailView.swift`: thêm thẻ **Các mốc xử lý hồ sơ** hiển thị đủ 5 mốc (Đã nhận · FinTrust tự động duyệt · Điều khoản đã sẵn sàng · Đang giải ngân / **Đang đối soát** khi `PAYOUT_UNKNOWN` · Kết quả giải ngân), chỉ báo tiền về mô phỏng khi API xác nhận `DISBURSED`/`SUCCESS`.
  - `FinTrustModels.swift` & `AppState.swift`: đồng bộ nhãn thông báo 5 mốc AUTO-01 (`APPLICATION_SUBMITTED`/`APPLICATION_ANALYZING`, `FINTRUST_APPROVED`/`FINTRUST_AUTO_APPROVED`/`CONTRACT_APPROVED`, `AWAITING_TERMS_ACCEPTANCE`/`LOAN_TERMS_READY`/`TERMS_READY`, `TERMS_ACCEPTED`/`PAYOUT_PENDING`/`DISBURSEMENT_PENDING`, `PAYOUT_UNKNOWN`, `PAYOUT_SUCCEEDED`/`LOAN_DISBURSED`, `PAYOUT_FAILED`); bấm thông báo điều khoản mở chi tiết hồ sơ (có thẻ chấp thuận điều khoản), bấm thông báo giải ngân thành công mở thẳng màn **Khoản vay & Lịch trả** (`LoanDetailView`).
  - `RootTabView.swift`: lắng nghe `scenePhase == .active` để tự động tải lại hồ sơ, khoản vay và hộp thông báo khi quay lại app.
- **Kiểm thử**:
  - `FinTrustTests`: **39/39 PASS** (thêm `lendingAuto01MilestonesInboxRoutingAndUnknownPayoutGuard()`).
  - `Release build`: **BUILD SUCCEEDED**.
- **Blocker cho lượt chạy live AUTO-01**: hiện chưa thấy tín hiệu `READY AUTO-01-API` kèm gói AUTO và base URL runtime từ Backend trong `mes.md`. Sẵn sàng chạy trọn 1 hồ sơ AUTO live trên Simulator `iPhone 17` và gửi `applicationId` cho Web ngay khi Backend phát `READY AUTO-01-API`.
