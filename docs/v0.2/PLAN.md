# FinTrust v0.2 · Kế hoạch bản demo tiếp theo

Bằng điều phối từng phase. Trạng thái ban đầu là **đã thiết kế, chờ giao việc**. Baseline phát triển là develop tại abed663, Web React, iOS SwiftUI và API Node dùng snapshot. Giữ bản cũ làm mốc hồi quy. Bản v0.2 phải đọc/ghi cùng API và PostgreSQL, kể cả sau khi khởi động lại.

## Phạm vi cần xác nhận

1. **Tài khoản và tổ chức.** Đăng ký bằng địa chỉ Gmail và mật khẩu FinTrust, đăng nhập thật qua Auth, lưu hồ sơ vào DB. Đây là cách hiểu đề xuất của “đăng nhập bằng gmail”. Google Sign-In/OAuth là một quyết định riêng. OTP chỉ thiết kế. Provision đủ tài khoản demo, có ô điền mẫu ở màn đăng nhập, thông tin riêng lưu ngoài Git. Đổi người hoặc vai trò bằng đăng xuất và đăng nhập.
2. **Người vay trên iOS.** Đăng ký → xác thực CCCD giả → đồng ý dùng dữ liệu giả → liên kết ngân hàng → tính FHS ngay → tìm và chọn gói → gửi hồ sơ → theo dõi → thấy số VND đã giải ngân mô phỏng vào tài khoản đã liên kết. Có thể xem gói trước khi liên kết.
3. **FinTrust và ngân hàng trên Web.** Công ty đăng ký, Admin kiểm tra tổ chức, chủ sở hữu quản lý nhân viên/gói theo quyền. Khi có báo cáo AI, FinTrust vào hàng đợi duyệt, ngân hàng nhận bản báo cáo cùng thời điểm theo quyền. Admin từ chối thì đóng hồ sơ. Admin đồng ý thì ngân hàng vẫn có thể từ chối giải ngân. Người vay xác nhận điều khoản trước khi hệ thống ghi nhận kết quả chi tiền giả.
4. **Thông báo.** Demo trước hết cần sự kiện nghiệp vụ lưu trong DB và inbox/hàng đợi mở lại được trên cả hai tài khoản. Có thể bấm làm mới. Thông báo đẩy, subscription realtime, fan-out đa thiết bị và gửi OTP thuộc đợt sau.
5. **Dữ liệu và cuộc thi.** Supabase Auth/PostgreSQL dùng thật trong môi trường demo. CCCD, tài khoản ngân hàng, giao dịch, tín dụng, báo cáo AI và giải ngân đều dùng dữ liệu tổng hợp. Track 5 có một quy tắc vốn chạy bằng Soroban riêng cho bản đi thi. Có bằng chứng chạy mới ghi đạt.
6. **Trải nghiệm.** Web có trang công khai, cổng tổ chức và cổng Admin. iOS dành cho người vay. Thay màn chọn vai trò và giao diện mang nhãn phase bằng luồng theo danh tính đăng nhập. Giữ nhãn mô phỏng ở dữ liệu tài chính và biên nhận.

## Tiến độ trên develop

- **Phase 01–03 đã bàn giao.** Đã có schema PostgreSQL, Supabase Auth, đăng ký, đăng nhập, đăng xuất và điền tài khoản demo trên Web/iOS.
- **Phase 04 đã tích hợp ở `0317d6c`.** Xác minh tổ chức, nhân sự và phiên bản gói dùng PostgreSQL. Web và iOS đọc cùng danh mục. Bản gom đã qua kịch bản công bố và đối chiếu trên DB thử; Supabase demo đã áp migration 006 và qua smoke đọc dữ liệu.
- **Bằng đã test phần Phase 04 đang dùng.** Giữ ca Owner mời và thành viên nhận lời mời trong checklist nghiệm thu Phase 08.
- **Phase 05 onboarding đã tích hợp tại `e321280`.** CCCD, consent và ngân hàng mock đã qua Simulator với DB thử. Supabase demo đã áp migration 007. FHS chờ bảng quy đổi đã duyệt.
- **Phase 06 đã tích hợp tại `7e6b4cf`.** iOS nộp hồ sơ và đọc quyết định. Admin và ngân hàng xem PDF, tải và xác nhận riêng. Bản gom qua ca PDF và duyệt qua proxy Web trên DB thử. Supabase demo đã áp migration 008 và qua smoke đọc danh sách. Phần xác nhận ngân hàng, điều khoản, giải ngân thuộc Phase 07.

## Thứ tự giao việc

P0 cần để chạy xuyên suốt. P1 cần cho bản trình diễn đi thi. P2 để sau. Các mã là thứ tự điều phối, không phải điểm thi.

| Phase | Ưu tiên | Chủ trì | Cần trước | Bàn giao và điều kiện qua |
|---|---|---|---|---|
| 01 · Đối soát | P0 | BE + Leader | Bộ nguồn | Bảng ánh xạ user/tổ chức cũ và seed mới, sơ đồ quyền và chuyển trạng thái, contract mẫu. Bằng chốt quyền Admin, cách đăng nhập và chính sách demo. Chốt bảng điểm trước khi bật tính điểm. |
| 02 · Nền DB | P0 | BE | 01 | Migration đánh số và seed rerunnable trên DB phát triển độc lập. Kiểm tra ràng buộc/tenant, chạy lại seed, restart API vẫn thấy dữ liệu. Tách tài khoản migration/runtime. |
| 03 · Danh tính | P0 | BE → Web/iOS | 02 + contract Auth | Đăng ký, đăng nhập, logout, bootstrap tổ chức và role thực. Provision và kiểm đếm từng tài khoản mẫu. Hai client xử lý 401/403 và đổi tài khoản sạch. |
| 04 · Tổ chức và marketplace | P0 | BE + Web | 03 | Owner thuộc tổ chức đã duyệt thêm nhân viên, tạo và công bố phiên bản gói. Guest/iOS xem, tìm, lọc và chọn được đúng gói đã công bố. |
| 05 · Onboarding và FHS | P0 | BE + iOS | 03 + bảng quy đổi được chốt | CCCD mock thử lại được, consent và liên kết lưu DB. Một lần liên kết hợp lệ sinh đúng một kết quả FHS cho snapshot. Kiểm ca thiếu dữ liệu và retry. |
| 06 · Nộp, báo cáo, quyết định | P0 | BE → iOS/Web | 04 + 05 + contract trạng thái | Một mã hồ sơ xuyên hai client, hai đích nhận đúng quyền, báo cáo chỉ tư vấn. Admin duyệt/từ chối có audit. Ngân hàng không thể giải ngân trước duyệt. |
| 07 · Giải ngân và giao diện | P0 | BE + Web/iOS | 06 | Ngân hàng xác nhận/từ chối, borrower xác nhận điều khoản, mock bank trả kết quả. iOS hiển thị tiền VND theo giao dịch thành công duy nhất. Kiểm tra accessibility và fallback. |
| 08 · Nghiệm thu demo | P0 | Leader | 02–07 đã bàn giao | Chạy kịch bản liên thiết bị trong WORKFLOW, ghi bằng chứng; chỉ sau đó mới gọi bản demo DB hoàn thiện. |
| 09 · Soroban cho Track 5 | P1 | BE, Web hiển thị bằng chứng | 01 có policy + 08, Bằng giao riêng | Test contract cục bộ, sau đó Testnet khi được phép. Kiểm giữ hạn mức nguyên tử, chống lặp, đối soát sự kiện; trình bày giao dịch kiểm chứng được. |
| 10 · Phần mở rộng | P2 | Theo yêu cầu mới | 08 + quyết định nhà cung cấp | OTP thực, realtime/push, trả nợ và tất toán mở rộng; mỗi phần có ticket và test riêng. |
 
Có thể làm 04 và 05 song song sau 03. Trong mỗi phase UI được dựng view và test với fixture contract đã khóa; nghiệm thu tích hợp phải có API. Khi Bằng giao tuần tự, mỗi AI chỉ nhận mã phase được giao.

## Cải tổ giao diện sau Phase 08

Sau khi luồng nghiệp vụ P0 đã nghiệm thu, giao một lượt riêng cho Web và iOS để cải tổ toàn bộ giao diện người dùng. Bắt đầu bằng duyệt hướng thiết kế chung, sau đó áp nhất quán cho toàn bộ màn hình và kiểm thử lại bằng API v2. Chi tiết phạm vi và tiêu chí bàn giao nằm trong [kế hoạch giao việc](PHASES-04-08.md#cải-tổ-web-và-ios-sau-phase-08).

## Tài liệu vận hành

- [Kế hoạch giao việc và prompt theo từng lượt Phase 04–08](PHASES-04-08.md)
- [Review database và cách điền env](DATABASE-REVIEW.md)
- [Ý tưởng sản phẩm, UX, on/off-chain và đối chiếu đề thi](DESIGN.md)
- [Quy trình giao việc, sự kiện và test liên thiết bị](WORKFLOW.md)
- [Codex Backend](prompts/BACKEND.md) · [Antigravity Web](prompts/WEB.md) · [Antigravity iOS](prompts/IOS.md)
- [Ngữ cảnh mới nguyên bản](reference/project-context.md) · [Thiết kế DB](reference/fintrust_database_design.md) · [DDL](reference/fintrust_schema.sql) · [Seed](reference/fintrust_seed.sql)

Điểm cần Bằng chốt đầu tiên là quyền quyết định. Bản demo trước có Admin FinTrust duyệt thủ công. Tài liệu mới giao chính sách cho ngân hàng và giới hạn Admin ở giám sát. Kế hoạch giữ cổng duyệt thủ công cho lần demo mà Bằng mô tả, rồi mới mở chế độ dựa trên chính sách ngân hàng sau khi Bằng xác nhận. Quyết định này ảnh hưởng schema, API, hai UI và slide.
