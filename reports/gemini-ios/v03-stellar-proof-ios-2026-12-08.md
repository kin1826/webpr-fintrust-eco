# Bàn giao mục “Bằng chứng Stellar” — FinTrust iOS (v0.3)

- **Worktree**: `fintrust-worktree-gemini-ios` · nhánh `feat/v03-ios-demo`
- **Đối chiếu**: `../fintrust-worktree-codex/services/api/docs/v03-backend.md` (BE-05) và `../fintrust-worktree-codex/services/api/docs/v03-blockchain-proof-examples.json`
- **Phạm vi**: Thêm mục **Bằng chứng Stellar** trong màn **Chi tiết hồ sơ** (`ApplicationDetailView`) dùng thành phần SwiftUI và cơ chế tải lại hiện có; giữ tách biệt hoàn toàn với trạng thái xét duyệt hồ sơ, giữ nguyên tài khoản mẫu, luồng đăng nhập, nộp hồ sơ và không sửa Backend/contract.

---

## 1. File đã sửa

| File | Thay đổi chính |
| --- | --- |
| `apps/ios/FinTrust/Models/FinTrustModels.swift` | Thêm `BlockchainProofStatus` (`PENDING`, `CONFIRMED`, `FAILED`) và `BlockchainProof` (optional trên `V2ApplicationDTO` và `BorrowerApplication`). Chỉ sinh `explorerURL` (`https://stellar.expert/explorer/testnet/tx/<txHash>`) khi `status == .confirmed`, `network == "testnet"` (case-insensitive) và `txHash` hợp lệ (64 ký tự hex). |
| `apps/ios/FinTrust/DesignSystem/StatusBadge.swift` | Thêm `StatusBadge.blockchainProof(_:)` với màu sắc tách biệt trạng thái từ chối hồ sơ (`PENDING` xanh dương, `CONFIRMED` xanh lá, `FAILED` vàng cảnh báo) và `.fixedSize(horizontal: false, vertical: true)` hỗ trợ Dynamic Type. |
| `apps/ios/FinTrust/App/AppState.swift` | Truyền `blockchainProof` qua `mapV2Application`; khi tải chi tiết (`refreshApplicationDetail` / `acceptLoanTerms`) cập nhật đúng giá trị server trả (kể cả `null`/thiếu trường); khi tải danh sách (`refreshApplications`) giữ nguyên bằng chứng đã nạp nếu list không trả trường này. |
| `apps/ios/FinTrust/Features/Applications/ApplicationDetailView.swift` | Thêm `stellarProofCard(_:)` hiển thị mục **Bằng chứng Stellar** riêng biệt với thẻ trạng thái hồ sơ; ẩn hoàn toàn khi `blockchainProof == nil`; hiển thị thời điểm xác thực, mã giao dịch rút gọn và nút `Link` **Xem giao dịch** chỉ ở `CONFIRMED` + `testnet` + `txHash` hợp lệ; đầy đủ VoiceOver label/hint và Dynamic Type. |
| `apps/ios/FinTrustTests/FinTrustTests.swift` | Thêm 2 unit test (`stellarProofDecodesAllFiveBE05ExamplesAndExplorerLinkRules`, `stellarProofRefreshDetailAndPostSubmissionFlow`). |
| `apps/ios/FinTrustUITests/FinTrustUITests.swift` | Thêm 2 UI test trên Simulator (`testStellarProofAllFixtureStatesAndPostSubmissionDetail`, `testStellarProofLiveAPISubmissionAndDetail`). |

---

## 2. Kết quả Build & Test (phân tách rõ dữ liệu mẫu vs API thật)

### 2.1. Unit Tests — `FinTrustTests` (dữ liệu mẫu / mock HTTP)
- **Lệnh**:
  ```bash
  xcodebuild test -project apps/ios/FinTrust.xcodeproj -scheme FinTrust \
    -destination "platform=iOS Simulator,id=04AC6403-01DA-4988-BF3B-1795CE0226A7" \
    -derivedDataPath /tmp/ft-v03-dd -only-testing:FinTrustTests
  ```
- **Kết quả**: **`TEST SUCCEEDED`** (**29/29 passed**, 0 failures).
- **Ca kiểm bằng dữ liệu mẫu BE-05**:
  - `PENDING` (`txHash: null` và `txHash` hợp lệ): nhãn `Đang xác thực trên Stellar`, không có link Explorer.
  - `CONFIRMED` (`network: "testnet"`, `txHash` 64 hex, `confirmedAt`): nhãn `Đã xác thực trên Stellar`, có URL `https://stellar.expert/explorer/testnet/tx/<hash>`.
  - `CONFIRMED` thiếu `txHash`, `txHash` sai định dạng, hoặc `network != "testnet"`: nhãn `Đã xác thực trên Stellar`, không sinh link Explorer.
  - `FAILED` (`txHash: null` và `txHash` hợp lệ): nhãn `Chưa thể xác thực trên Stellar`, không có link Explorer, giữ nguyên `application.status = WAITING_FINTRUST_ADMIN`.
  - Hồ sơ cũ (`blockchainProof: null`) và chế độ tắt tích hợp (thiếu khóa `blockchainProof`): decode thành `nil` bình thường.
  - Luồng `refreshApplicationDetail` chuyển `PENDING` → `CONFIRMED` → `null` và giữ bằng chứng khi gọi `refreshApplications`.

### 2.2. Simulator UI Test — Dữ liệu mẫu BE-05 (local fixture server `127.0.0.1:4499`)
- **Lệnh**: `TEST_RUNNER_FINTRUST_UI_STELLAR_FIXTURE=1 TEST_RUNNER_FINTRUST_API_BASE_URL="http://127.0.0.1:4499/api/v2/" xcodebuild test ... -only-testing:FinTrustUITests/FinTrustUITests/testStellarProofAllFixtureStatesAndPostSubmissionDetail`
- **Kết quả**: **`TEST SUCCEEDED`** (`1/1 passed`, `96.433s`).
- **Ca đã kiểm trên Simulator**:
  1. `CONFIRMED` đầy đủ (`a404f0c4-5695-4f1e-8e9c-05a6dac04365`) → hiện mục **Bằng chứng Stellar**, nhãn `Đã xác thực trên Stellar`, `Thời điểm xác thực`, nút **Xem giao dịch**.
  2. `CONFIRMED` thiếu `txHash` (`a404f0c4-5695-4f1e-8e9c-05a6dac04366`) → hiện `Đã xác thực trên Stellar` + thời điểm, **ẩn** nút **Xem giao dịch**.
  3. `PENDING` có `txHash` (`11111111-1111-4111-8111-111111111111`) → hiện `Đang xác thực trên Stellar`, **ẩn** nút **Xem giao dịch**.
  4. `FAILED` có `txHash` (`22222222-2222-4222-8222-222222222222`) → hiện `Chưa thể xác thực trên Stellar`, **ẩn** nút **Xem giao dịch**, trạng thái hồ sơ vẫn là `Chờ FinTrust xét duyệt`.
  5. Hồ sơ cũ (`blockchainProof: null`, `33333333-...`) → **ẩn** mục **Bằng chứng Stellar**, mở chi tiết bình thường (`Đã giải ngân`).
  6. Chế độ tắt tích hợp (thiếu trường, `44444444-...`) → **ẩn** mục **Bằng chứng Stellar**, mở chi tiết bình thường (`Đã giải ngân`).
  7. Luồng nộp hồ sơ mới → bấm **Xem trong Hồ sơ của tôi** → mở chi tiết hồ sơ mới (`55555555-...`) → thấy `Đang xác thực trên Stellar` → bấm nút làm mới trên toolbar → cập nhật sang `Đã xác thực trên Stellar` + hiện nút **Xem giao dịch**.

### 2.3. Simulator UI Test — API thật (`http://127.0.0.1:4423/api/v2/`)
- **Lệnh**: `TEST_RUNNER_FINTRUST_UI_LIVE_STELLAR_API=1 TEST_RUNNER_FINTRUST_API_BASE_URL="http://127.0.0.1:4423/api/v2/" xcodebuild test ... -only-testing:FinTrustUITests/FinTrustUITests/testStellarProofLiveAPISubmissionAndDetail`
- **Kết quả**: **`TEST SUCCEEDED`** (`1/1 passed`, `28.239s`).
- **Ca đã kiểm với API thật**: Đăng nhập bằng tài khoản mẫu Người vay 1 (`Minh Anh`) → mở tab **Hồ sơ** → mở chi tiết hồ sơ thật `2f681a55-4cea-4a32-8844-d8a9bddbbf9e` → bấm làm mới → API thật trả `CONFIRMED` với `txHash` `2ae9c949…2b996490`, thời điểm `19:20 08/12/2026`, hiển thị đầy đủ badge **Đã xác thực trên Stellar** và nút **Xem giao dịch**, độc lập với trạng thái hồ sơ `Chờ FinTrust xét duyệt`.

---

## 3. Ảnh màn hình CONFIRMED

1. **Dữ liệu mẫu BE-05 (`a404f0c4-5695-4f1e-8e9c-05a6dac04365`)**: `reports/gemini-ios/stellar-proof-assets/stellar-01-confirmed.png`
2. **API thật (`http://127.0.0.1:4423/api/v2/`, hồ sơ `2f681a55-4cea-4a32-8844-d8a9bddbbf9e`)**: `reports/gemini-ios/stellar-proof-assets/stellar-02-live-api-detail.png`
