WEB

## 1. Mục tiêu

Hoàn thiện FinTrust Admin và Lender Portal trên `apps/web/` cho `fintrust-lending-demo-01`. Làm `WEB-01` đến `WEB-04` từ đợt B. Ưu tiên một luồng đi từ tạo gói, thấy hồ sơ iOS, xem báo cáo, xét thủ công và theo dõi giải ngân đến thống kê.

## 2. Ngữ cảnh và đầu vào

- Worktree riêng `/Users/admin/Kin/something/fintrust-champ-economy/fintrust-worktree-web-lender-floor`, nhánh `feat/lending-demo-web`, baseline tối thiểu `6ee7f27` hoặc commit tích hợp Leader chỉ định. Đọc `../fintrust-pr/AGENTS.md`, `../fintrust-pr/docs/leader/fintrust-lending-demo-plan.md`, `fintrust-lending-rules.md` cạnh kế hoạch và checkpoint contract từ Backend. Dùng thành phần Web v2 hiện có trong `pages/portal`, `pages/lender`, `pages/admin` và các service adapter.
- Kiểm `pwd`, branch, HEAD và diff trước khi làm. Worktree `fintrust-worktree-gemini` có WIP từ đợt trước. Chỉ nhận checkpoint Admin/Lender đã được Leader review. ACK đầu phiên với baseline và hai file hợp đồng/fixture đã đọc.

## 3. Phạm vi và trình tự

1. **WEB-01.** Wizard năm bước có tiến trình, lưu bản nháp, quay lại và xem lại. Bước Kỳ vọng lấy dữ liệu cho AI. Bước Điểm sàn có nút nhập tay và nút AI, panel cách tính có **Đồng ý** đóng panel để tự tick và **FinTrustAI phân tích** chuyển mục rồi tự chạy nếu form hợp lệ. Kiểm phần ghi điểm, lý do, stale khi điều chỉnh đầu vào và xác nhận điểm cuối. Bước Giải ngân mặc định manual với lựa chọn auto cần panel policy, nội dung ủy quyền cả Contract và Admin. Đóng panel giữ manual. Bước Xác nhận có checkbox và xem lại toàn bộ policy. Sau publish, hỗ trợ xem, ẩn, tạo bản mới và tình trạng chờ đồng bộ.
2. **WEB-02.** Admin có hàng chờ TH2/TH3, mã lý do và báo cáo đúng quyền. Cho Admin từ chối/chấp thuận, lưu lý do qua API. Ngân hàng xem thông báo đang phân tích trước chuyển giao. Sau chuyển giao hiển thị đúng trạng thái và PDF. Manual có xem/duyệt/từ chối trên hồ sơ được cấp quyền. Auto chỉ theo dõi. Staff không có chức năng quản lý gói, export hay báo cáo toàn tổ chức.
3. **WEB-03.** Theo dõi dựa trên trạng thái từ API gồm đang chờ điều khoản/đợi giải ngân/đối soát/đã giải ngân. Hiển thị số thực tế, nguồn quyết định, loại giải ngân và chi tiết hoa hồng phát sinh/đã nhận/chưa nhận trên Admin. Lender dashboard có số liệu, lọc và phản hồi khi chưa có dữ liệu.
4. **WEB-04.** Owner/Manager xuất Excel theo filter và tenant. Admin tạm dừng nhận hồ sơ để ẩn gói và có yêu cầu ngừng khi đã giải quyết khoản cũ. Kiểm các lỗi từ Backend, màn narrow, bàn phím, trạng thái tải và thông báo lỗi thao tác. Giữ các hồ sơ và điều khoản version cũ có thể đọc theo quyền.

## 4. Quyền file

Sửa `apps/web/` và báo cáo `reports/gemini-web/`. Đọc API/fixture và tài liệu. Chuyển vấn đề DTO sang Backend, thông tin rule sang Blockchain qua Leader. Không gọi agent phụ, không sửa Backend/Rust/iOS. Dùng Auth demo và fixtures, tránh tạo bản mock độc lập lệch hợp đồng.

## 5. Hợp đồng

Chỉ nối API v2 theo `lending-demo-api-v1`, xác nhận từng checkpoint `BE-01`/`BE-02`/`BE-03`/`BE-04`/`BE-05`/`BE-06`. Tuân thủ DTO của từng scope Admin/Lender/Staff và trạng thái đọc báo cáo. Ánh xạ việc render và hành động vào response của server. Demo một application ID chung với iOS.

## 6. Bàn giao

Phát `READY WEB-xx` với commit, routes, version API, hướng dẫn chạy, cổng UI, profile Auth demo, screenshots có dữ liệu giả lập, verdict build và browser test. Nếu fixture-only ghi rõ trạng thái. Nêu đúng mốc nào đã nối live.

## 7. Nghiệm thu

Chạy `npm run typecheck -w @fintrust/web`, `npm run test -w @fintrust/web` và `npm run build -w @fintrust/web`. Test browser wizard, hai cách đặt sàn, hủy xác nhận auto, chọn lại policy, tạo version mới, các hàng chờ TH1/2/3, PDF role access, Staff manual, dashboard/commission và tải `.xlsx`. Cùng borrower application ID từ iOS mở đúng Admin/Lender. Kiểm ghi rõ không cần staff action với auto.

## 8. Phụ thuộc và blocker

Chỉ mở ở đợt B khi Leader xác nhận `BC-03` và `BE-01` đã đủ. Làm fixture và layout khi chờ runtime. `WEB-01` nối `BE-02`, `WEB-02` nối `BE-03`, `WEB-03` nối `BE-04`/`BE-05`, `WEB-04` nối `BE-06`. Thiếu API hoặc quyền worktree thì nêu chính xác phần độc lập đã hoàn tất và cần dependency nào. Leader chịu trách nhiệm tích hợp nhánh chung.
