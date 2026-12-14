# FinTrust · Nghiệm thu lượt 1

**10/12/2026 · Run `fintrust-lending-demo-01`**

## Kết quả

**Lượt 1 đạt nghiệm thu local và đã đủ điều kiện mở lượt 2.** Blockchain `2fb6bf3` và Backend `9a1f2bc` là hai checkpoint đã nghiệm thu.

### Kiểm lại bản sửa Backend `9a1f2bc`

- Chạy Auth/API trên PostgreSQL 16.16 với WASM Blockchain đã kiểm checksum. TH1 tự duyệt. TH2 và TH3 đều qua cả đường Admin chấp thuận và từ chối. Hai hồ sơ TH3 vẫn có 0 lượt đánh giá Contract.
- Owner/Manager chỉ nhận đúng một thông báo đang phân tích dù gửi lại yêu cầu. Sau handoff có thông báo báo cáo riêng. Trước handoff, API chặn cả metadata, PDF và ghi nhận đã xem. Sau handoff, Owner/Manager nhận PDF có đánh giá và diễn giải nguồn `GEMINI` hoặc `TEMPLATE_FALLBACK`. Staff được phân công nhận bản rút gọn. Vai trò chưa được giao và tổ chức khác bị chặn.
- Hồi quy Auth/API Phase 04–07 đạt. Node có 12 đạt, 0 lỗi, 3 ca Proof DB bỏ qua vì chưa thiết lập URL runtime riêng cho bộ unit. Hai chế độ Gemini được kiểm bằng phản hồi mô phỏng.

### Kiểm lần đầu trên Backend `fa40090`

Đối tượng review là Blockchain `2fb6bf3` và Backend `fa40090`, chung baseline `6ee7f27`. Leader chạy lại trên bản trích xuất commit riêng. Ba file Backend chưa commit liên quan Bank simulator, lifecycle proof và migration `202612100010` thuộc việc tiếp theo và nằm ngoài bản nghiệm thu này. Phần chỉnh sửa `docs/prompts/CODEX.md` trong worktree Backend được giữ nguyên.

| Phạm vi | Bằng chứng Leader chạy lại |
| --- | --- |
| ABI và LendingRules | Build lại Rust workspace và WASM release, checksum khớp. 32 chuỗi, 62 lời gọi WASM qua toàn bộ assertion XDR và event. Hai lifecycle proof hash khớp vector. 5 test Proof Contract đạt. |
| PostgreSQL và intake | PostgreSQL 16.16 cục bộ. Cả DB sạch và DB nâng cấp v0.4 đều qua migration `001`–`003`, kiểm FTS và hai thành phần, gợi ý hết hiệu lực, xác nhận policy, công bố và phân quyền. Hai yêu cầu đồng thời chỉ tạo một hồ sơ, replay trả lại hồ sơ cũ. |
| TH1–TH3 qua HTTP | TH1 `c9061b3b-41ad-45ac-bce0-f3e8a9b150e5` trả `CONTRACT_PASS`. TH2 `23bf9d6c-c320-4516-9c75-d07a2aaa296c` trả `CONTRACT_FAIL` do `CASH_FLOW` và Admin từ chối có lý do. TH3 `55de629c-92f2-4934-b08f-407f77fcee70` trả `FLOOR_NOT_MET`, có 0 lần đánh giá Contract và được Admin chấp thuận chuyển tiếp. Hai lần đánh giá WASM có fingerprint khớp khi đọc lại. Lender bị từ chối truy cập PDF trước chuyển giao. |
| Hồi quy và lỗi | Auth/API v2 qua Phase 04–07. Bộ Node có 12 test đạt và 3 test Proof DB bỏ qua vì lượt unit chưa truyền URL runtime riêng. Unit kiểm Gemini 429 → fallback, dữ liệu Gemini có cấu trúc, RPC chưa rõ → readback và adapter đọc WASM `DATA_REQUIRED`. |

Thiết lập kiểm thử dùng Auth giả lập, PostgreSQL tạm và dữ liệu mẫu. Gemini được kiểm bằng phản hồi mô phỏng. Bằng chứng Blockchain đến từ Soroban local. Testnet, Web và iOS tích hợp còn ở các mốc sau.

## Hai việc đã sửa trong BE-03

1. **Bản PDF ngân hàng thiếu nội dung đánh giá.** Bản Admin có điểm, cờ rule và diễn giải. Bản ngân hàng chỉ có số tiền, kỳ hạn và câu chuyển giao. Khi Gemini sinh nội dung thành công, metadata bản ngân hàng vẫn cố định là `TEMPLATE_FALLBACK`. Yêu cầu là ngân hàng được xem báo cáo đánh giá sau khi nhận hồ sơ. Tạo bản diễn giải và các dữ kiện phù hợp quyền Lender. Với Staff thủ công, giữ phạm vi đã định bằng bản rút gọn nếu cần. Giữ quyền xem PDF trước/sau handoff. [Template PDF](../../../fintrust-worktree-codex/services/api/src/lending-report-demo.mjs) · [Metadata báo cáo](../../../fintrust-worktree-codex/services/api/src/application-reports-v02.mjs)
2. **Thiếu sự kiện thông báo nhận hồ sơ đang phân tích cho ngân hàng.** Danh sách và chi tiết có trả `AnalysisNotice`, còn luồng submit chỉ ghi audit và job. Thông báo Lender hiện phát khi báo cáo được chuyển. Tạo thông báo ban đầu chống trùng khi nhận hồ sơ, chỉ chứa thông tin trạng thái phù hợp, sau đó giữ thông báo chuyển giao riêng. [Luồng nhận hồ sơ](../../../fintrust-worktree-codex/services/api/src/applications-v02.mjs) · [Thông báo báo cáo](../../../fintrust-worktree-codex/services/api/src/lending-review-worker.mjs)

## Prompt đã dùng để sửa lượt 1 · Backend

```text
CODEX(BACKEND)
Sửa hai điểm nghiệm thu BE-03 của run fintrust-lending-demo-01 trong worktree ../fintrust-worktree-codex. Đọc AGENTS.md và docs/leader/fintrust-lending-demo-round-1-review.md ở repo chính. Tiếp tục từ fa40090. Giữ nguyên WIP BE-04, migration 202612100010 và docs/prompts/CODEX.md. Tách commit sửa BE-03 để Leader kiểm riêng.

1. Sau handoff, bản báo cáo ngân hàng phải có nội dung đánh giá dùng được và diễn giải Gemini khi Gemini chạy thành công. Giữ dữ kiện chính thức từ assessment, phân quyền Admin, Lender Owner/Manager và Staff manual đúng contract. Nếu cần, dùng bản rút gọn riêng cho Staff. Thể hiện đúng nguồn Gemini hoặc fallback. Trước handoff, metadata/PDF/view vẫn bị chặn.
2. Khi submit thành công, tạo thông báo cho đúng Owner/Manager rằng hồ sơ đang được FinTrust phân tích. Replay cùng key không nhân đôi thông báo. Thông báo chỉ mang ID và trạng thái phù hợp. Sau handoff có thông báo báo cáo riêng. Không mở quyền xem PDF sớm.

Làm cả hai trong một lượt. Bổ sung kiểm thử tập trung cho hai regression, kiểm PDF sau handoff có nội dung và source đúng ở ca Gemini stub thành công và fallback, cùng quyền Staff/tenant khác. Chạy lại smoke TH1–TH3 với PostgreSQL và WASM local. Thử cả Admin duyệt và từ chối cho TH2 và TH3 trên dữ liệu riêng. Gửi READY BE-03 lại kèm commit và lệnh/kết quả. Dừng để Leader kiểm mốc sửa rồi mới mở lượt 2.
```
