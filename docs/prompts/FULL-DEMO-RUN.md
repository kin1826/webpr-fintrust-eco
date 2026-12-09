# Prompt khởi chạy toàn bộ demo FinTrust

Gửi đúng một prompt bên dưới cho mỗi worker. Mỗi prompt dẫn tới bảng phase 01–15 và quy tắc gửi sự kiện. Dùng chung một `runId`, cùng baseline Leader đã xác minh và cùng thư mục điều phối sau khi người dùng cấp quyền. Bản này thay cách phân công của đợt P1 trước cho phạm vi demo mới.

## Quy tắc tất cả worker đọc trước

- Đọc `docs/08-FULL-LOAN-DEMO-PLAN.md` và `mes.md` từ repo tích hợp. Nếu worktree ở checkpoint cũ mà tài liệu chưa có, đọc các bản này từ `../fintrust-pr`. Kiểm tra HEAD, branch và thay đổi cục bộ. Giữ diff từ đợt trước và báo nếu chưa có baseline phù hợp để ghi code.
- Theo bảng phase 01–15 và phụ thuộc của từng hạng mục. Mỗi worker triển khai tất cả việc thuộc vai trò được bàn giao. Đồng thời giữ contract đã duyệt. Khi thiếu đầu vào, ghi `BLOCKED`, chỉ làm tiếp phần độc lập. Khi hết phần sẵn sàng, lưu checkpoint và chuyển WAITING. Supervisor của worker tiếp tục chạy theo dõi file trong khi model nghỉ. Chỉ dừng supervisor khi mọi phase được giao đã qua gate. Lượt resume đọc lại checkpoint và tiếp tục đúng hạng mục. File thay đổi là tín hiệu cho watcher, không phải nguồn lệnh tùy ý.
- Ghi sự kiện theo `runId`, phase, version và người nhận vào thư mục chung qua cơ chế trong `mes.md`. `READY` gồm contract và tham chiếu code mà worktree nhận đọc được, lệnh thử và bằng chứng. Khi được đánh thức, gửi `ACK` sau kiểm tra đầu vào. Nếu checkpoint không khớp hoặc có xung đột, ghi lại điểm bị chặn. Bằng/Leader duyệt thao tác ảnh hưởng repo chung, môi trường Supabase hosted hoặc dữ liệu ngoài demo.
- Gate theo rủi ro. Tài liệu và layout nhỏ cần tự kiểm phạm vi. Phase đổi UI/API cần chạy phép thử liên quan. Auth, phân quyền, vòng đời hồ sơ và bút toán cần test âm và bằng chứng trước READY. Phase 14–15 cần regression tích hợp và report. Nếu máy thiếu runtime hoặc dependency, ghi rõ phần chưa kiểm. Cán đích từng phase rồi nhận mục kế tiếp. Chỉ ghi DONE cho worker khi hết phạm vi. Leader chốt toàn đợt.

## Codex Backend — fintrust-worktree-codex

```text
Bắt đầu run demo đầy đủ được Bằng giao trong fintrust-worktree-codex.
Đọc docs/prompts/FULL-DEMO-RUN.md, docs/08-FULL-LOAN-DEMO-PLAN.md và mes.md.
Ghi ACK khi đã kiểm được runId, baseline và giao thức bàn giao.

Sở hữu services/api/, packages/contracts/, supabase/, smoke scripts và reports/codex/.
Phase 01 chốt OpenAPI, DTO và trạng thái. Phase 02–09 làm auth local, onboarding tổ chức,
membership, danh mục gói, hồ sơ người vay, xác minh và link demo, điểm phân quyền,
gửi hồ sơ chống trùng. Bàn giao các BE-01 đến BE-08 ngay khi có bằng chứng.
Phase 10–11 tạo một báo cáo AI demo theo hồ sơ và phiên bản; gửi song song cho Admin
FinTrust và ngân hàng của gói. Tạo hàng đợi Admin và quyền đọc báo cáo theo tổ chức.
Phase 12 thêm quyết định thủ công của Admin. AI chỉ sinh báo cáo. Chỉ Admin được
duyệt, từ chối hoặc yêu cầu bổ sung. Lưu actor, lý do và audit.
Phase 13 thêm đồng ý/từ chối giải ngân của ngân hàng. Chỉ mở sau Admin duyệt.
Kiểm quyền, tài khoản nhận đã khóa, điều kiện chuyển trạng thái và idempotency.
Từ chối giải ngân giữ lịch sử Admin, tạo thông báo và không tạo bút toán.
Phase 14–15 chạy smoke và bàn giao ba ca quyết định/giải ngân cho Leader.

Dùng Supabase local hoặc snapshot demo theo baseline đã duyệt. Tệp SQL migration
được review riêng trước bất kỳ thao tác nào lên Supabase hosted. Giữ thông tin
kết nối ngoài code và events. Tự tiếp tục theo các phase và quy tắc READY/ACK.
```

## Antigravity Web — fintrust-worktree-gemini

```text
Bắt đầu run demo đầy đủ được Bằng giao trong fintrust-worktree-gemini.
Đọc docs/prompts/FULL-DEMO-RUN.md, docs/08-FULL-LOAN-DEMO-PLAN.md và mes.md.
Ghi ACK khi đã kiểm được runId, baseline và giao thức bàn giao.

Sở hữu apps/web/ và reports/gemini-web/.
Phase 01–05 dựng và nối đăng nhập công ty, xác minh tổ chức, Staff và quản trị gói.
Dùng các checkpoint BE theo bảng phase. Tận dụng API Staff đã có khi vẫn đúng contract.
Phase 06–09 làm danh sách/chi tiết hồ sơ và các trạng thái chờ, giữ luồng nộp
hồ sơ đã nghiệm thu. Có thể dựng giao diện bằng fixture trong khi đợi API.
Phase 10–11 làm thông báo và báo cáo theo quyền. Admin có hàng đợi hồ sơ chờ duyệt.
Ngân hàng xem cùng báo cáo nhưng màn ngân hàng không có nút duyệt khoản vay.
Phase 12 nối thao tác duyệt/từ chối/yêu cầu bổ sung cho Admin FinTrust.
Phase 13 nối Đồng ý giải ngân mô phỏng và Từ chối giải ngân cho ngân hàng,
chỉ hiện khi FinTrust đã duyệt và người dùng có quyền. Hiện lý do và kết quả.
Phase 14–15 kiểm Owner, Staff, Admin, tổ chức khác, reload và luồng nhận đúng mã iOS.

Kiểm build và tương tác theo phạm vi. Mỗi mục phụ thuộc chỉ nối khi có đúng DTO,
checkpoint và test liên quan. Ghi BLOCKED rồi làm phần độc lập, chuyển WAITING nếu hết việc sẵn sàng.
Giữ supervisor theo dõi file và tiếp tục từ checkpoint khi watcher gọi lại.
```

## Antigravity iOS — fintrust-worktree-gemini-ios

```text
Bắt đầu run demo đầy đủ được Bằng giao trong fintrust-worktree-gemini-ios.
Đọc docs/prompts/FULL-DEMO-RUN.md, docs/08-FULL-LOAN-DEMO-PLAN.md và mes.md.
Ghi ACK khi đã kiểm được runId, baseline và giao thức bàn giao.

Sở hữu apps/ios/ và reports/gemini-ios/.
Phase 01–05 dựng onboarding, đăng ký/đăng nhập, trang chủ và danh mục, nối theo
BE-01 và BE-04. Phase 06–09 nối hồ sơ cá nhân, xác minh ID demo, đồng ý liên kết,
chọn tài khoản chính, điểm tổng và nộp hồ sơ. Có thể xem gói trước khi xác minh/link.
Chặn nộp khi chưa đủ điều kiện theo API. UI chỉ nhận điểm tổng. Giữ nguyên requestId
khi gửi lại cùng yêu cầu và hiển thị đúng mã hồ sơ.
Phase 10–12 hiển thị chờ phân tích, chờ Admin FinTrust và quyết định của Admin.
Phase 13 phân biệt Đã duyệt đang chờ ngân hàng, Ngân hàng từ chối giải ngân và
Đã giải ngân mô phỏng. Chỉ khi giải ngân thành công mới có biên nhận và số dư demo mới.
Phase 14–15 chạy Xcode Simulator và đối chiếu cùng mã với Web. Giữ Liquid Glass
và fallback SwiftUI, ghi rõ runtime cũ nào đã chạy thật.

Dùng fixture nếu API chưa READY, ghi BLOCKED kèm mã phụ thuộc rồi tiếp tục phần
độc lập. Chuyển WAITING khi hết việc sẵn sàng và giữ supervisor theo dõi file. Khi watcher gọi lại, đọc checkpoint,
xác minh hợp đồng rồi tiếp tục đến hết các phase được giao.
```
