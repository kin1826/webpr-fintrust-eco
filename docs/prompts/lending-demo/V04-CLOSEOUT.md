# FinTrust · Prompt hoàn thiện v0.4 sau khi Bằng duyệt

Gửi nguyên khối từ dòng đầu. Phạm vi, thứ tự merge và checklist ở [kế hoạch hoàn thiện v0.4](../../leader/fintrust-v04-closeout-plan.md). Baseline mới `a6b41a1`. Mỗi worker đọc AGENTS.md, FINTRUST-HANDOFF.md, kiểm branch/HEAD/diff và tiếp tục đúng worktree. Mỗi bàn giao có commit, migration/ABI/DTO nếu liên quan, lệnh, verdict, giới hạn và bằng chứng. Nhánh tích hợp do Leader quản lý.

## Backend · Khóa kỳ, đồng bộ và Testnet

```text
CODEX(BACKEND)
Làm trong fintrust-worktree-codex sau khi Bằng duyệt, trên nhánh riêng lấy baseline a6b41a1. Sở hữu services/api/, schema, contract HTTP và Backend tests. Đọc kế hoạch docs/leader/fintrust-v04-closeout-plan.md ở repo chính.

1. Phát READY V04-CONTRACT sớm. Chốt ngày nghiệp vụ, DTO khả năng trả kỳ, lỗi, decision/settlement/proof status, dữ liệu hoa hồng và fixture Web/iOS. Chốt consent ngoại lệ theo quyết định đã duyệt. Giữ đường đọc dữ liệu cũ.
2. Trong prepareInstallmentDebit, lấy replay/attempt cũ trước, rồi kiểm ngày đến hạn và thứ tự kỳ khi tạo debit mới dưới khóa giao dịch chung manual/AutoPay. Khóa kỳ sau đến đúng ngày. Kỳ đầu tính từ thời điểm provider xác nhận giải ngân theo Asia/Ho_Chi_Minh, tháng ngắn kẹp ngày cuối tháng. Giữ lịch đã lưu. Kiểm retry trước/sau provider, request cạnh tranh và không trừ hai lần khi kết quả UNKNOWN.
3. Rà FTS và nghĩa vụ sau đồng bộ nguồn, giải ngân, thanh toán, quá hạn, trả bù, tất toán. Chỉ cập nhật từ bằng chứng xác nhận, dùng revision đúng trước khi mở hồ sơ mới. Rà AutoPay kết thúc khi tất toán, phí một lần, hủy và thiếu số dư. Ghi commission 50 bps một lần, ngăn dashboard hiểu phát sinh là đã nhận.
4. Khi Blockchain giao V04-CHAIN, nối register/readback/evaluate bằng Stellar Testnet RPC. Dùng outbox/proof v0.3, thêm các lifecycle proof theo bảng, ghim network/contract hash/ledger và tách trạng thái kỹ thuật khỏi nghiệp vụ. Dùng template PDF và gợi ý hiện có.

Nghiệm thu hai đường DB sạch/nâng cấp, HTTP TH1–TH3, AUTO/manual, ngày 11/01–11/02, tháng ngắn, trả tay/AutoPay song song, UNKNOWN, lỗi mạng/restart/replay, tất toán, FTS, Excel và readback Testnet thật. Phát READY V04-LIVE kèm runtime và evidence; báo rõ phần chưa chạy.
```

## Blockchain · Deployment, ABI và bằng chứng

```text
CODEX(BLOCKCHAIN)
Làm trong fintrust-worktree-blockchain sau khi Bằng duyệt, nhánh riêng từ a6b41a1. Sở hữu blockchain/, ABI, vectors và kiểm Testnet. Đọc AGENTS.md, FINTRUST-HANDOFF.md và kế hoạch ở fintrust-pr/docs/leader/fintrust-v04-closeout-plan.md.

Rà Proof Contract, LendingRules, ABI và lịch sử deployment. Giữ phép xét trực tiếp của LendingRules và tính bất biến policy. Chốt schema proof cho intake, quyết định ngoại lệ, giải ngân, commission, payment, overdue và settlement. Dùng lại contract hiện có nếu ABI đáp ứng. So schema input/event/storage, chỉ dùng mã opaque, commitment và dữ liệu giả lập.

Sau khi có cấu hình Testnet của team, xác minh contract/version hoặc deploy cần thiết. Bàn giao manifest công khai, checksum, role, cách cấu hình an toàn, vector, lệnh gọi và đọc lại. Chạy policy đúng phiên bản, evaluate PASS/FAIL, proof theo loại, sai quyền/revision, duplicate và timeout. Chỉ báo thành công khi RPC SUCCESS và giá trị đọc lại khớp. Không ghi secret hoặc dữ liệu thật vào nhật ký hoặc chain. Phát READY V04-CHAIN sớm với ABI và smoke, cập nhật evidence sau chạy thật.
```

## Web · Trạng thái live và vai trò ngân hàng

```text
WEB
Làm ở fintrust-worktree-web-lender-floor sau khi Bằng duyệt, nhánh riêng từ a6b41a1. Chỉ sửa apps/web/ và báo cáo Web. Đọc AGENTS.md, FINTRUST-HANDOFF.md và kế hoạch v0.4. Giữ shell Admin và Lender đã nhập vào baseline.

Theo READY V04-CONTRACT, nối trạng thái đồng bộ policy/version, hồ sơ Admin/Owner/Manager/Staff, AUTO/manual, proof theo mốc và dashboard/Excel cùng scope. Chỉ thêm xác nhận riêng cho ngoại lệ nếu phương án được duyệt yêu cầu. Tách trạng thái chuyển tiền khỏi proof. Chỉ hiện link giao dịch khi API xác nhận Testnet có hash. Trong lúc chờ Backend live, dùng fixture đã khóa để test adapter.

Chạy typecheck/test/build. Sau V04-LIVE, kiểm trên trình duyệt cùng hồ sơ iOS, gồm chờ điều khoản, phân quyền Staff, dashboard/Excel và link proof Testnet. Bàn giao commit và ID/bằng chứng, ghi rõ live hay fixture.
```

## iOS · Thanh toán đúng kỳ và đồng bộ hồ sơ

```text
IOS
Làm ở fintrust-worktree-gemini-ios sau khi Bằng duyệt, nhánh riêng từ a6b41a1. Chỉ sửa apps/ios/ và báo cáo iOS. Giữ polling AUTO và bản sửa decode hồ sơ giải ngân ở baseline. Đọc AGENTS.md, FINTRUST-HANDOFF.md và kế hoạch v0.4.

Dùng DTO Backend ở READY V04-CONTRACT để khóa CTA theo khả năng thanh toán thật. Hiện ngày mở kỳ, kỳ chưa đến hạn và xử lý đang đối soát. Giữ idempotency key nếu mất phản hồi/PENDING/UNKNOWN, dùng key mới cho lần thử mới sau failure terminal được xác nhận. Đồng bộ dư nợ/FTS, biên nhận, inbox và proof sau sự kiện. Giữ deep link đúng hồ sơ/khoản/kỳ và phiên người dùng.

Chạy build và unit test trước với fixture ngày 10/01, 11/01, kỳ hai 11/02, replay và kết quả lỗi. Bàn giao lệnh, testcase và commit. Leader chạy Simulator live một lượt sau tích hợp, phối hợp lấy cùng applicationId với Web khi có V04-LIVE.
```
