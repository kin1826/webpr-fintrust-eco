# FinTrust · Checkpoint giao việc

Run `fintrust-lending-demo-01`. Baseline `6ee7f27`. Xem [kế hoạch, phân vai và ma trận nghiệm thu](./fintrust-lending-demo-plan.md).

[Prompt gửi theo từng lượt](../prompts/lending-demo/GUI-THEO-LUOT.md) dùng để tiếp tục hai phiên Codex đang có và mở Web/iOS khi đủ bàn giao.

## Đổi AI trong cùng worktree

Mỗi worktree đang tham gia có `FINTRUST-HANDOFF.md` ở thư mục gốc. AI mới đọc file này và `AGENTS.md`, kiểm HEAD/diff thực tế, rồi tiếp tục phase đã giao từ checkpoint gần nhất. Khi đổi AI giữa phase, cập nhật file bàn giao hoặc report có đường dẫn từ đó cùng bằng chứng test. Bảng này dùng để tìm đúng worktree theo vai trò.

| Vai trò | File bàn giao |
| --- | --- |
| Backend | [FINTRUST-HANDOFF.md](../../../fintrust-worktree-codex/FINTRUST-HANDOFF.md) |
| Blockchain | [FINTRUST-HANDOFF.md](../../../fintrust-worktree-blockchain/FINTRUST-HANDOFF.md) |
| Web | [FINTRUST-HANDOFF.md](../../../fintrust-worktree-web-lender-floor/FINTRUST-HANDOFF.md) |
| iOS | [FINTRUST-HANDOFF.md](../../../fintrust-worktree-gemini-ios/FINTRUST-HANDOFF.md) |

## Bàn giao theo worktree

| Worker | Prompt | Mốc đầu | Trạng thái |
| --- | --- | --- | --- |
| Codex Backend | [BACKEND.md](../prompts/lending-demo/BACKEND.md) | `BE-04` | Lượt 1 đạt tại `9a1f2bc`. Có thể gửi prompt tiếp tục `BE-04`–`BE-06`. |
| Codex Blockchain | [BLOCKCHAIN.md](../prompts/lending-demo/BLOCKCHAIN.md) | `BC-03` | Lượt 1 đạt tại `2fb6bf3`, Backend đã ACK gọi và đọc lại quyết định. |
| Antigravity Web | [WEB.md](../prompts/lending-demo/WEB.md) | `WEB-01` | Đủ điều kiện mở lượt 2 trong `feat/lending-demo-web`. |
| Antigravity iOS | [IOS.md](../prompts/lending-demo/IOS.md) | `IOS-01` | Đủ điều kiện mở lượt 2 trong `feat/lending-demo-ios`. |

Đã xác nhận ACK lúc mở phiên. `ACK` này xác nhận giao việc, chưa phải `READY` của ABI hay API. Trước khi ghi code hoặc bàn giao, worker đọc lại HEAD sau khi Leader chuẩn bị nhánh.

## Bàn giao gần nhất

- **Bản demo hợp nhất ở `41d247d` trên `integration/lending-demo`.** Gộp giao diện Admin Control Center, Giám sát Admin, Lender Control Shell và Tổng quan Lender từ WIP của `fintrust-worktree-gemini` vào các luồng API/AUTO-01 mới. iOS đọc được hồ sơ đã giải ngân khi `payout.id` vắng mặt và lấy mã khoản vay từ `loan.id`. Regression dùng response của hồ sơ AUTO đã giải ngân `6688beb4-49a7-4bb4-8db4-84822e8db55a`. Web 86/86, build đạt. iOS 41/41. Chrome đã dùng ô tài khoản demo để đăng nhập và xác nhận Admin `/admin/monitoring` và Owner `/lender` hiển thị giao diện mới cùng dữ liệu live. Web bàn giao ở `http://127.0.0.1:5193/`, iPhone 17 Simulator đã mở bản mới với cùng Backend `http://127.0.0.1:4021/api/v2/`. Bản chạy này dùng ngân hàng mô phỏng và Soroban local. Ca nghiệm thu UI toàn vòng đời còn mở. Các worktree gốc và `develop` chưa đổi.
- **AUTO-01 đã gộp vào bản test `integration/lending-demo` tại `06a7cbc`.** Backend `710e46b`, Web `01cf46f`, iOS `858d423`. Leader chạy lại HTTP trên PostgreSQL tạm với Soroban WASM, đạt ca SUCCESS (hồ sơ `12277f94-4ab9-4ee1-9cdf-c1197b1ce9c7`), UNKNOWN rồi đối soát, FAILED và kiểm inbox theo vai trò. Web typecheck/test 86/86/build đạt, iOS unit 40/40 đạt. Web test `http://127.0.0.1:5193/` kết nối API `http://127.0.0.1:4021/api/v2/`. Gói AUTO được chuẩn bị trên runtime này là `ef39c3fb-5bd4-4abb-8476-bd14d2975610` và borrower demo FTS 84. Ca UI chéo cùng một applicationId vẫn mở. [Bàn giao Backend AUTO-01](../../../fintrust-worktree-codex/reports/codex/fintrust-auto-01-backend.md)
- **Bản tích hợp để Bằng test.** Nhánh `integration/lending-demo` tại `74e17b9`, worktree `/private/tmp/fintrust-lending-integration.mchBZF`, đã gộp `2fb6bf3`, `938eb6b`, `1ab6bb6` và `9c909d8`. Web tại `http://127.0.0.1:5192/` trả HTTP 200, proxy `/api/v2/health` xác nhận PostgreSQL và Soroban local trên Backend `:4020`. Đã qua typecheck Web. iOS mở `apps/ios/FinTrust.xcodeproj` trong worktree tích hợp và dùng API `http://127.0.0.1:4020/api/v2/`. Ca UI chéo vẫn mở. `develop` giữ `6ee7f27`.
- **Bản sửa cuối Backend đạt kiểm tra độc lập tại `938eb6b`.** Migration `013` qua cả PostgreSQL mới và nâng cấp v0.4. Replay AutoPay sau hủy vẫn `CANCELLED`, lần thử phí mới sau thất bại chỉ thu thành công một lần, payout `FAILED` đóng gate và nộp lại được. iOS `9c909d8` có bằng chứng Simulator live đã kiểm lại trong bundle kết quả. Trên API chung `:4020`, Leader đối chiếu hồ sơ `bc8e271b-45b5-4336-8406-bb9b64b3b066`: Admin thấy `WAITING_FINTRUST_ADMIN`/`FLOOR_NOT_MET`, Owner thấy `ANALYZING`, Staff chưa được giao trả 404. GATE-04 còn ca UI chéo: Admin chấp thuận hồ sơ demo này trên Web, Owner phân công, Staff xem PDF rồi duyệt, iOS chấp thuận điều khoản và trả một kỳ, kiểm dashboard/Excel cùng hồ sơ. Chưa merge `develop`.
- **Kiểm lại bản sửa lượt 2.** Backend `9d0929c` và Web `1ab6bb6` đã qua các bài kiểm cũ, nhưng probe mới thấy replay bật lại AutoPay đã hủy, phí AutoPay thất bại không thể thử lại và payout `FAILED` giữ khóa hồ sơ. GATE-04 chờ các ca này và UI chéo. Xem [bằng chứng và prompt sửa](./fintrust-lending-demo-round-2-retest.md).
- **GATE-04 đang Review.** Đã chạy lại Backend `a9f046f`, Web `aff7bb0` và build iOS `b71288e`. Cần sửa các lỗi phục hồi giao dịch, quyền Staff manual, terms hết hạn, job/proof và hợp đồng live Web/iOS trước nghiệm thu tổng. Xem [biên bản lượt 2](./fintrust-lending-demo-round-2-review.md).
- **Leader đã mở mốc lượt 2.** Blockchain `2fb6bf3` và Backend `9a1f2bc` đạt nghiệm thu local. Xem [bằng chứng kiểm lại BE-03](./fintrust-lending-demo-round-1-review.md). Web/iOS dùng API/fixture tại worktree Backend theo `9a1f2bc`, rồi nối các phần vòng đời khi Backend bàn giao.
- `BC-01` đã phát `READY` ở mức **bản nháp chờ Backend ACK**. ABI, vector và checker nằm tại `../fintrust-worktree-blockchain/blockchain/lending/`. Leader chạy lại checker với Stellar SDK trong worktree Backend, qua 30 chuỗi và 54 lời gọi XDR. Đây là kiểm định dạng dây và vector; bằng chứng thực thi LendingRules bằng WASM thuộc `BC-02`/`BC-03`.
- `BE-01` đã có bản nháp API, OpenAPI và fixture TH1–TH3 tại `../fintrust-worktree-codex/packages/contracts/v0.2/`. Kiểm checkpoint của Backend để xác định `ACK BC-01` và `READY BE-01` trước khi mở phần phụ thuộc.

## Phiên đã gửi prompt

| Worker | Mã phiên CLI | Nhật ký local |
| --- | --- | --- |
| Backend | `01a25ffe-6b27-7460-8fb9-7342e4384e7d` | `/private/tmp/fintrust-lending-backend.QCwWRb/events.jsonl` |
| Blockchain | `01a25ffe-7e8f-78f1-91d4-933ec0f83f55` | `/private/tmp/fintrust-lending-blockchain.OSuaIE/events.jsonl` |

## Quy ước resume

- Lượt mới đọc checkpoint và đối chiếu branch, commit, diff, output test, session trước khi tiếp tục. Chỉ khởi chạy phiên mới khi chưa có phiên cùng run và role đang làm việc.
- Leader nhận `READY` đã kèm chứng cứ rồi gửi cho đúng người phụ thuộc. Worker nhận kiểm đầu vào và phản hồi `ACK`. Nhánh còn thiếu môi trường, quyền hoặc dữ liệu ghi `BLOCKED` và phần việc độc lập có thể chạy.
- Khi `BC-03` có local evidence, Backend đã xác nhận ABI và `BE-01` sẵn cho Web/iOS, Leader mở đợt B. Gate release theo mục 6 của kế hoạch.
