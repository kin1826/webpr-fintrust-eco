IOS

## 1. Mục tiêu

Hoàn thiện hành trình người vay trong iOS cho `fintrust-lending-demo-01`. Phụ trách `IOS-01` đến `IOS-03` ở đợt B. Kết quả cần chạy cùng Backend và Web từ nộp đơn tới giải ngân, trả nợ, AutoPay và xin vay lại.

## 2. Ngữ cảnh và đầu vào

- Worktree `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-gemini-ios`, nhánh `feat/lending-demo-ios`, baseline `6ee7f27` hoặc checkpoint mới Leader chỉ định. Đọc `../fintrust-pr/AGENTS.md`, `../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md`, `fintrust-lending-rules.md` cạnh kế hoạch và contract Backend. Kiểm `apps/ios/FinTrust` hiện có, SwiftUI AppState, mẫu v0.4 bank link, FTS, application details và thông báo.
- Kiểm `pwd`, branch, HEAD và diff. ACK với phiên bản API/fixture, scheme và simulator dự kiến. Dùng dữ liệu demo, giữ luồng CCCD và liên kết ngân hàng hiện hành.

## 3. Phạm vi và trình tự

1. **IOS-01.** Hiện FTS tổng và trạng thái thiếu dữ liệu. Điểm dưới sàn có cảnh báo và vẫn nộp được khi precheck khác đạt. Giữ idempotency key cho retry cùng thao tác. Khi server trả 409 `APPLICATION_IN_PROGRESS`, hiện “Bạn đang có gói vay cần xử lý, vui lòng đợi”. Nộp xong đọc dữ liệu thật của hồ sơ gồm trạng thái, điều khoản và lý do từ chối phù hợp quyền. Hiện phân tích, chờ Admin, chờ ngân hàng, chờ điều khoản, đợi giải ngân, đối soát. Reload khi quay lại/đăng nhập; đồng bộ FTS khi khoản trước đã giải ngân và API đã cập nhật dữ liệu.
2. **IOS-02.** Xem và chấp thuận điều khoản, khoản vay active, lịch trả, dư nợ, biên nhận, trạng thái lỗi/unknown. Thanh toán thủ công qua luồng demo, kiểm API xác nhận rồi đổi hiển thị. So sánh Free với AutoPay, ghi đúng 19.000 ₫ cho một khoản trong toàn kỳ hạn, có quy trình thanh toán phí mẫu/ủy quyền/hủy. Hiện nhắc 3/1 và trễ hạn cho Free, thêm 10/5 và thiếu số dư cho AutoPay. Điều hướng từ thông báo vào đúng khoản/kỳ. Dùng thông tin từ Backend cho trạng thái đến hạn và quá hạn.
3. **IOS-03.** Chạy với API dùng chung, kiểm lặp request, đang có hồ sơ, chờ giải ngân, đã giải ngân/vay lại và mất mạng. Kiểm VoiceOver, Dynamic Type và Reduce Motion phù hợp. Kiểm lại iOS v0.4 on-device hoặc simulator và ghi giới hạn thực tế. Bàn giao kết quả chéo một application ID nhìn được trên Web.

## 4. Quyền file

Sửa `apps/ios/` và report `reports/gemini-ios/`. Chỉ đọc schema, Web, Backend, docs chung. Không gọi agent phụ. Dùng lại design tokens, service URLSession/Codable và thông báo đã có. Backend xử lý các thay đổi quyền, xếp lịch, rút tiền và dữ liệu điểm thành phần.

## 5. Hợp đồng

API v2 `lending-demo-api-v1`. Dùng profile local của Backend, cùng project/seed với Web. Dùng message/code Backend trả, map enum state nhất quán. Giá AutoPay, kết quả capture, trạng thái ủy quyền, nghĩa vụ, proof event và quyền nộp tiếp lấy từ server.

## 6. Bàn giao

Phát `READY IOS-xx` kèm commit, version DTO, scheme/Simulator, build/test commands, cổng và base URL, mã fixture, kết quả test, các giới hạn. Bàn giao ảnh hoặc `.xcresult` nếu có với dữ liệu giả lập. Ghi source live/fixture của mỗi mốc.

## 7. Nghiệm thu

Chạy `xcodebuild -list -project apps/ios/FinTrust.xcodeproj` rồi build/test scheme `FinTrust` với Simulator sẵn có. Kiểm FTS tổng, nộp dưới sàn, hai hồ sơ đồng thời, từ chối có lý do, ký điều khoản, payout pending/unknown/active, đăng nhập lại, trả tay, đăng ký AutoPay, nhắc thiếu số dư/quá hạn, lần vay kế tiếp. Thử nội dung lớn và UI state tải/lỗi; chạy chứng minh cùng application ID với Web.

## 8. Phụ thuộc và blocker

Chỉ mở đợt B khi Leader phát xác nhận `BC-03`/`BE-01`. Có thể làm UI từ fixture đã khóa khi chờ API. `IOS-01` nối `BE-03`, `IOS-02` nối `BE-04` và `BE-05`, `IOS-03` chạy trên môi trường tích hợp. Nếu Backend thiếu trường hoặc lỗi mapping, ghi ví dụ không có dữ liệu nhạy cảm và handoff đúng owner. Dừng phần phụ thuộc khi chưa xác minh READY, tiếp tục phần độc lập.
