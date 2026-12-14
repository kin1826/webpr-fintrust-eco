# Checkpoint Workflow Visualizer

- Trạng thái bàn giao: chờ Bằng kiểm thử. Chưa có xác nhận nghiệm thu từ người dùng.
- Nền làm việc: `develop`, HEAD `dbc1531`, kèm các thay đổi đã tích hợp trong worktree. Checkpoint này ghi nhận trạng thái trước khi bổ sung các phần mới cho trang chủ.
- Demo: Web `http://127.0.0.1:5178`, Backend `http://127.0.0.1:4427`. Xem lại tại Admin → Hồ sơ → Lịch sử → Mở Workflow Visualizer. Thử Preview tự mở bằng cách nộp hồ sơ mới khi Preview được bật ở thanh công cụ Admin.
- Mốc đã kiểm: 98 test Web qua, build Web đạt, smoke Backend/Soroban qua luồng tra cứu hai vòng và kiểm quyền đọc của Admin, API đọc Workflow của 4 hồ sơ đang hiển thị trên Supabase demo. Đã xem bố cục Canvas và Data Inspector trên Chrome với dữ liệu minh họa.
- Mốc cần người dùng kiểm: cửa sổ tự mở, thao tác trên Canvas, chuyển Live/phát lại, xuất PNG và mở lại từ Lịch sử.
- Nguồn: `apps/web/src/pages/admin/workflow/`, `AdminDemoPreview.tsx` và `services/api/src/admin-workflow-preview.mjs`. Replay đọc lịch sử, gồm dữ liệu thực tế có sẵn của từng hồ sơ.
