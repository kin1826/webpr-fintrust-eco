# FinTrust · Kiểm lại bản sửa lượt 2

**10/12/2026 · GATE-04 chưa đạt.** Backend `9d0929c`, Web `1ab6bb6`, iOS `3b975a5`; ABI/WASM Blockchain `2fb6bf3`. Kiểm từ bản trích xuất commit, chưa merge `develop`.

## Kết quả đã chạy

- Backend qua smoke trên PostgreSQL 16.16 cài mới và nâng cấp v0.4. Xác minh gián đoạn trước/sau provider, replay/đối soát, AutoPay và trả tay song song, terms hết hạn, một khoản vay/lịch/hoa hồng cho một payout. Smoke Auth/API chạy qua TH1–TH3 bằng WASM local, kiểm Staff được giao xem PDF rồi duyệt, ràng buộc tenant, loan/AutoPay/inbox, dashboard JSON/Excel cùng bộ lọc. Proof giải ngân và hết hạn kỳ trả có `CONFIRMED` và outbox `DONE` trên adapter mock.
- Web qua typecheck, production build và **83/83 test**. iOS qua **38/38 test** trên iPhone 17 Simulator với ký Debug mặc định. Lượt đầu tắt ký có một ca Keychain trả `-34018`; chạy lại với cấu hình mặc định thì ca này đạt.
- Smoke API cùng mã hồ sơ `2b79ccf1-34bb-4175-9bb6-7904118d3e9a` qua Admin, Staff ngân hàng, giải ngân và trả nợ. Bằng chứng này đến từ các lời gọi HTTP trong harness. Kỳ nghiệm thu riêng bằng UI Web và Simulator trên hồ sơ mới vẫn mở.

## Phát hiện cần đóng

Ba ca bổ sung dưới đây đã tái hiện trên cả DB cài mới và DB nâng cấp. Các probe chỉ chạy trong bản trích xuất tạm, dùng dữ liệu mô phỏng.

| Mức | Owner | Kết quả và tiêu chí đóng |
| --- | --- | --- |
| P1 | Backend | **Replay có thể tái kích hoạt AutoPay đã hủy.** Bật với key K, hủy, gửi lại đúng body/key K. Kết quả `ACTIVE`. Request cũ phải giữ trạng thái hủy và không tái cấp quyền debit. Khởi tạo ủy quyền mới cần thao tác/key mới, giữ tối đa một phí thành công cho khoản vay. [Enable AutoPay](../../../fintrust-worktree-codex/services/api/src/lending-lifecycle.mjs#L531) |
| P1 | Backend | **Giải ngân đã thất bại vẫn khóa người vay.** Simulator xác nhận `FAILED`, reconcile giữ `PAYOUT_FAILED`, hồ sơ mới nhận `APPLICATION_IN_PROGRESS`. Chốt hành vi phục hồi hoặc đóng hồ sơ khi thất bại đã xác nhận. Nếu cho nộp lại, ghi `closed_at` trong cùng transaction và giữ trạng thái cũ để audit. Chỉ giữ khóa khi còn khả năng tiền về. [Finalize payout](../../../fintrust-worktree-codex/services/api/src/lending-lifecycle.mjs#L208) |
| P2 | Backend + iOS | **Thử lại phí AutoPay sau thiếu số dư vẫn ghi FAILED ngay cả với key mới.** Backend cố định một provider key cho khoản vay và tái dùng cả attempt đã thất bại. Cho phép một attempt mới khi thất bại đã xác nhận, giữ nguyên provider key khi PENDING/UNKNOWN và ngăn hai lần thu thành công. Trên iOS, nút trả tay hiện giữ cùng key cho cả trạng thái thất bại đã kết thúc. Chuyển sang key mới khi người dùng chủ động thử lại sau kết quả terminal, giữ key nếu kết quả chưa rõ. [Backend](../../../fintrust-worktree-codex/services/api/src/lending-lifecycle.mjs#L545) · [iOS chạy thanh toán](../../../fintrust-worktree-gemini-ios/apps/ios/FinTrust/Features/Loans/LoanDetailView.swift#L548) |

## Prompt Backend

```text
CODEX(BACKEND)
Tiếp tục tại ../fintrust-worktree-codex, nhánh feat/lending-demo-backend trên 9d0929c. Đọc FINTRUST-HANDOFF.md và ../fintrust-pr/docs/leader/fintrust-lending-demo-round-2-retest.md. Sửa cả ba ca Backend trong một lượt. Lưu idempotency của lần cấp quyền AutoPay để replay sau hủy không tái kích hoạt. Chỉ thao tác mới có thể cấp lại quyền, không thu phí lần hai nếu đã thu thành công. Cho thử phí với key mới sau failure đã xác nhận, giữ provider key khi PENDING/UNKNOWN. Với payout đã xác nhận FAILED, đóng hồ sơ và nhả gate trong transaction để nộp mới, ghi audit và giữ bản ghi lỗi. Giữ gate cho UNKNOWN.

Chạy probe cả DB mới/nâng cấp. Bắt buộc test cùng key sau hủy, key mới sau hủy, fee FAILED rồi thành công đúng một lần, provider UNKNOWN, payout FAILED và tạo được hồ sơ mới, cùng hồi quy gián đoạn trước/sau provider. Đưa test vào repo trong phạm vi Backend. Nếu response đổi, thông báo Web/iOS cùng commit và sample HTTP. Bàn giao READY BE-TERMINAL-FIX kèm commit, kết quả, runtime local dành cho mốc UI chéo hoặc lệnh bật lại. Giữ diff người dùng, không merge develop.
```

## Prompt iOS

```text
IOS
Tiếp tục tại ../fintrust-worktree-gemini-ios, nhánh feat/lending-demo-ios trên 3b975a5. Đọc FINTRUST-HANDOFF.md và ../fintrust-pr/docs/leader/fintrust-lending-demo-round-2-retest.md. Sửa vòng đời Idempotency-Key của trả tay và phí AutoPay. Giữ key khi đang gửi, mất phản hồi, PENDING hoặc UNKNOWN. Khi Backend xác nhận thất bại terminal và người vay bấm thử lại, dùng key mới. Khi hủy AutoPay thành công, lần xác nhận cấp quyền mới dùng key mới. Kiểm đúng response theo BE-TERMINAL-FIX. Bàn giao test trạng thái và một application ID từ Simulator trên API chung để Web đối chiếu. Chỉ sửa iOS, không merge develop.
```

Web đã đạt build/test trên bản sửa hiện tại. Web cần test dashboard, tải Excel và duyệt Staff trên hồ sơ live mà iOS bàn giao. Chuyển riêng lỗi Web nếu ca live phát hiện sai khác.
