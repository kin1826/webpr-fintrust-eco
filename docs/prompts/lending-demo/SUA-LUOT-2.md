# FinTrust · Prompt sửa lỗi nghiệm thu lượt 2

Run `fintrust-lending-demo-01`. Gửi cả ba prompt song song vào đúng worktree. Backend công bố hợp đồng sửa trước. Web và iOS có thể đọc code và lên ca kiểm thử ngay, rồi chốt phần nối khi có hợp đồng và response HTTP thật. [Biên bản nghiệm thu lượt 2](../../leader/fintrust-lending-demo-round-2-review.md)

## Codex Backend · Phục hồi giao dịch, phân quyền và hợp đồng API

```text
CODEX(BACKEND)
Tiếp tục run fintrust-lending-demo-01 trong ../fintrust-worktree-codex, nhánh feat/lending-demo-backend. Commit đã review a9f046f. Đọc FINTRUST-HANDOFF.md ở gốc worktree, ../fintrust-pr/AGENTS.md và ../fintrust-pr/docs/leader/fintrust-lending-demo-round-2-review.md. Kiểm HEAD và diff trước khi sửa. Giữ phần chỉnh riêng trong docs/prompts/CODEX.md. Chỉ sửa Backend, schema, contract, fixture và test thuộc Backend.

1. Làm và bàn giao hợp đồng HTTP sớm để Web/iOS nối. Chốt OpenAPI, fixture và sample HTTP cho dashboard JSON/Excel, loan list/detail, installments, payment/receipt, AutoPay enable/get/cancel và inbox. Ghi path, body, enums, error code và vai trò. Dashboard chốt số tổng và nguồn dòng chi tiết phù hợp; JSON và Excel dùng cùng scope/filter. Inbox có loại/mốc, loanId và installmentId. Hỗ trợ client lịch sử theo contract đã công bố. Phát READY BE-API-FIX kèm commit và sample response lấy từ API thật với dữ liệu demo. Báo rõ endpoint nào mới có fixture.

2. Sửa payout và payment bị kẹt PENDING khi tiến trình dừng trước khi gọi provider hoặc sau khi provider đã nhận nhưng DB chưa kết toán. Gửi lại hoặc reconcile theo khóa provider đã lưu. Giữ UNKNOWN đến khi xác nhận. Cùng idempotency key nhưng đổi terms ID phải trả xung đột. Dùng chung đường chuẩn bị/kết toán cho trả tay và AutoPay; recheck kỳ đã trả và ủy quyền đã hủy, chặn hai lệnh debit cho cùng kỳ. Một lần giải ngân chỉ tạo một khoản vay, một lịch trả và một dòng hoa hồng. Giữ borrower gate đến khi cập nhật nghĩa vụ và FTS.

3. Cho Staff được phân công duyệt thủ công sau handoff và sau khi đã xem PDF. Kiểm tenant, assignment và chế độ MANUAL ở server. Sửa hết hạn terms để trạng thái đóng và giải phóng gate được commit. Nối job nhắc và proof lifecycle qua runtime/outbox. Dùng lịch demo và adapter hiện có, chống ghi lặp. Kiểm proof đã đến adapter và có trạng thái đối soát.

4. Chạy PostgreSQL cài mới và nâng cấp v0.4, HTTP TH1–TH3 với WASM local, rồi chạy thêm ca lần lượt: ngắt trước provider và sau provider nhận; callback/replay nhiều lần; terms ID khác và terms hết hạn; Staff đã giao/chưa giao/khác tenant; trả tay đồng thời với AutoPay, hủy ủy quyền và UNKNOWN; nhắc nợ/proof theo ngày; borrower vay lại sau cập nhật revision; dashboard/Excel cùng filter. Kiểm authz và dữ liệu mẫu. Nếu có thể, gửi base URL runtime cục bộ và fixture IDs cho Web/iOS.

Phát READY BE-API-FIX ngay khi hợp đồng dùng được, rồi sửa tiếp mà không chờ client. Dừng ở READY BE-FIX khi các ca trên đạt, hoặc báo blocker cụ thể sau khi làm hết phần độc lập. Bàn giao commit, migration, lệnh test, kết quả thực và các ca chưa chạy. Ghi căn cứ tiếp tục trong FINTRUST-HANDOFF.md hoặc report liên kết từ đó. Không merge develop.
```

## Antigravity Web · Dashboard live và duyệt ngân hàng

```text
WEB
Tiếp tục run fintrust-lending-demo-01 trong ../fintrust-worktree-web-lender-floor, nhánh feat/lending-demo-web, commit đã review aff7bb0. Đọc FINTRUST-HANDOFF.md, ../fintrust-pr/AGENTS.md và biên bản docs/leader/fintrust-lending-demo-round-2-review.md từ repo chính. Kiểm HEAD/diff. Chỉ sửa apps/web/ và báo cáo Web.

Sửa dashboard Lender/Admin. HTTP client hiện đọc totals/items trong khi API trả applications/payouts/loans/ledger. Khi có READY BE-API-FIX, dùng sample HTTP thật để map đúng trường và nguồn danh sách Backend công bố. Xử lý dữ liệu trống và số 0, hiển thị số liệu theo filter, trạng thái payout, hoa hồng, và tải Excel đúng cùng scope/filter. Tách rõ dữ liệu fixture với mode Live API. Có thể chuẩn bị ca test cho hai dạng response và đọc đường đi UI trong lúc chờ contract.

Kiểm lại luồng Lender MANUAL sau READY BE-FIX: Owner/Manager hoặc Staff được giao xem đúng PDF rồi gửi quyết định. Staff chưa được giao không thấy hành động và API từ chối nếu gọi trực tiếp. Hồ sơ AUTO chỉ theo dõi. Kiểm Admin và Lender nhận đúng hồ sơ khi iOS bàn giao application ID live. Nếu cần đổi DTO/route, báo Backend theo checkpoint thay vì tự sửa code server.

Chạy typecheck, test, build và browser với API demo thật. Bàn giao READY WEB-FIX kèm commit, URL, application ID, bằng chứng dashboard có số thật, Excel đúng filter và ca Staff. Ghi phần chưa live nếu có. Có thể làm tiếp phần độc lập trong lúc chờ, dừng ở mốc test chung hoặc khi hết phần độc lập. Không merge develop.
```

## Antigravity iOS · Khoản vay, AutoPay và thông báo live

```text
IOS
Tiếp tục run fintrust-lending-demo-01 trong ../fintrust-worktree-gemini-ios, nhánh feat/lending-demo-ios, commit đã review b71288e. Đọc FINTRUST-HANDOFF.md, ../fintrust-pr/AGENTS.md và biên bản docs/leader/fintrust-lending-demo-round-2-review.md từ repo chính. Kiểm HEAD/diff. Chỉ sửa apps/ios/ và báo cáo iOS.

Khi có READY BE-API-FIX, đối chiếu request/response thật cho loan list, detail, installments, payment/receipt, AutoPay và inbox. Hiện AutoPay POST gửi feeVnd/authorizationVersion/authorized và bị VALIDATION. Loan detail trả envelope loan/installments, iOS đang decode DTO ở root. Installment cũng lệch installmentNo/dueDate so với sequence/dueOn. Dùng tên trường, enum và cấu trúc do hợp đồng đã chốt. Bổ sung test Swift decode bằng sample HTTP từ Backend. Giữ idempotency key khi retry, phân biệt PENDING/UNKNOWN/FAILED với thanh toán thành công. Kiểm thông báo mở đúng khoản vay và kỳ trả theo loanId/installmentId, xử lý loại thông báo chưa biết theo UI hiện có.

Chuẩn bị test và phần UI độc lập khi chờ contract. Sau READY BE-FIX, chạy Simulator với API demo có dữ liệu thật từ runtime cục bộ. Nộp hồ sơ và trao cùng application ID cho Web. Kiểm điều khoản, payout, danh sách/chi tiết khoản vay, thanh toán và receipt, đăng ký/hủy AutoPay 19.000 ₫, thông báo đúng kỳ và vay lại sau khi FTS đổi. Kiểm lại session/caches khi đăng nhập lại.

Chạy unit, build Release và test Simulator live. Bàn giao READY IOS-FIX kèm commit, scheme, simulator, base URL, application ID, lệnh và kết quả. Phân biệt bằng chứng live với preview. Làm hết phần độc lập trước khi báo blocker. Dừng ở mốc test chung. Không merge develop.
```
