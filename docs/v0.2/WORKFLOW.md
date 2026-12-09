# Điều phối tuần tự và nghiệm thu

1. Bằng chọn mã trong [PLAN](PLAN.md), gửi prompt tương ứng kèm “Giao phase NN” và các quyết định đã chốt. Ba prompt dùng lại qua nhiều phase. Chưa giao phase thì chỉ đọc.
2. Leader kiểm tra HEAD/status của repo chính và worktree. Ba worktree hiện có lịch sử khác develop. Chọn baseline tích hợp cục bộ đã kiểm, bảo toàn diff; worker không tự reset/stash/rebase hoặc trộn thay đổi cũ. Đọc docs kế hoạch ở repo chính vì bản chưa commit có thể vắng ở worktree.
3. Backend công bố contract version ở packages/contracts, gồm request/response, status/permission, lỗi, fixture và cách test. Leader chuyển artifact đã kiểm hoặc đường dẫn đọc được cho hai UI. UI có thể làm phần độc lập; chỉ báo đạt sau test với API thật trên dữ liệu tổng hợp. Một chủ sở hữu cho mỗi file.
4. Đề xuất dùng sổ sự kiện chung `../fintrust-coordination/v02/mes.md` ngang cấp các worktree, do **Leader ghi** khi bắt đầu đợt được giao. Worker gửi report trong worktree và dẫn đường dẫn về Leader. Nếu cần song song, mỗi worker xuất event riêng dưới thư mục của mình, ghi file tạm rồi rename, Leader tổng hợp theo event ID để tránh ghi đè. Mỗi event gồm run ID, phase, worker, trạng thái, contract/version, dependency, đường dẫn bằng chứng và bước tiếp. Sổ v0.2 tách khỏi mes.md của đợt cũ.
5. Trạng thái dùng ASSIGNED, READY, BLOCKED, RESUMED, DONE và ACCEPTED. Khi chờ dependency trong đợt được giao, báo BLOCKED, làm nốt phần độc lập; nếu dùng chế độ chờ tự động, listener cấp hệ điều hành chờ file/event, đọc lại theo cursor khi reconnect. Đổi file không tự kích hoạt lại chat đã đóng. Watcher cũ có run ID/baseline/format riêng; cần kiểm tương thích và thử đánh thức một phiên trước khi dùng. Kế hoạch hiện dùng Bằng giao tuần tự, chưa bật watcher hoặc chạy nền.
6. Mỗi worker ghi `reports/<codex|gemini-web|gemini-ios>/v02-pNN-<thoi-diem>.md` nêu baseline, phạm vi file, contract/decision dùng, lệnh và kết quả thực tế, hạn chế, dependency. Khi UI dùng được, thêm vai trò, bước test và kỳ vọng. Chưa hoàn thành thì ghi chỗ dừng. Leader kiểm diff và test theo thứ tự BE → Web → iOS, ghi ACCEPTED rồi Bằng giao phase kế tiếp.

## Kịch bản nghiệm thu phase 08

| Bước | Thao tác trên môi trường demo DB | Bằng chứng mong đợi |
|---|---|---|
| 1 | Ghi mode và baseline. API và Web trỏ cùng DB dev, Xcode Simulator dùng FINTRUST_API_BASE_URL trỏ cùng API. Tạo borrower mới và tài khoản công ty qua UI, đăng xuất, đăng nhập bằng đúng mật khẩu. | Có identity + profile cho mỗi người, đăng nhập sai bị chặn. Restart backend rồi login lại vẫn thấy tài khoản. |
| 2 | Web đăng nhập Admin duyệt tổ chức. Đăng xuất → Owner thêm nhân viên, tạo một gói và publish. | Nhân viên có vai trò đã cấp, gói xuất hiện trên iOS; gói nháp và hồ sơ tenant khác không lộ. |
| 3 | iOS dùng borrower, thử CCCD mock lỗi rồi chọn ca đạt, consent, liên kết ngân hàng chính và chọn tài khoản nhận. Thử lại cùng liên kết. | FHS tổng trong 0–100 tính ngay khi mock sync đủ; một snapshot/version có đúng một kết quả; payload người vay không chứa điểm nhỏ. |
| 4 | iOS tìm gói vừa publish, xem điều khoản rồi nộp số tiền/kỳ hạn hợp lệ. Lưu mã hồ sơ. Web đăng nhập Admin, mở từ inbox/hàng đợi; trình duyệt riêng đăng nhập ngân hàng mở báo cáo cùng mã. | Một hồ sơ, cùng version báo cáo; ngân hàng xem được trước quyết định, thao tác giải ngân bị chặn. |
| 5 | Admin duyệt kèm lý do. Ngân hàng đồng ý, người vay xác nhận điều khoản, mock provider báo thành công. Làm mới iOS, thử gửi lại thao tác. | Chi tiết và tổng giải ngân khớp số tiền; tài khoản nhận che số đúng; không cộng hai lần. Logout/đổi borrower thì dữ liệu riêng biến mất. |
| 6 | Tạo hồ sơ thứ hai, Admin duyệt nhưng ngân hàng từ chối. Ca riêng Admin từ chối và ca provider timeout. | Có trạng thái/lý do đúng vai trò và audit; số tiền không tăng. Timeout chỉ đối soát trước khi thử lại. |
| 7 | Chạy API smoke trong DB thử độc lập, build/test Web, build iOS; thử runtime 26 và 17/18 có sẵn. Kiểm link trực tiếp sau logout, restart API và mở lại hai client. | Ghi phiên bản thật, mã hồ sơ, kết quả và phần chưa kiểm. Không reset dữ liệu Bằng đang dùng. Chỉ đánh dấu fallback đạt ở runtime đã test. |

Phase 09 có biên bản riêng cho contract local và bằng chứng Testnet. Bản demo DB đạt phase 08 không thay cho nghiệm thu blockchain.
