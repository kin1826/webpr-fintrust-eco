# Kế hoạch triển khai và phân công

**Phase 00 đang chờ duyệt bản cập nhật Web + iOS.** Chủ dự án duyệt phạm vi và mở hai phiên. Leader quản lý tài liệu, mốc tích hợp và nghiệm thu. Hai worktree giữ nguyên tên và nhánh.

| Phạm vi sửa | Chủ sở hữu | Trách nhiệm |
|---|---|---|
| `services/api/`, `packages/contracts/`, `apps/ios/`, npm workspaces và cấu hình root | Codex | API, fixture, quyền và kiểm thử server. SwiftUI, URLSession và kiểm thử Xcode. Cập nhật lockfile khi có dependency đã phối hợp |
| `apps/web/` | Gemini | Web từ bootstrap tới UI, route, client HTTP và test Web |
| `README.md`, `docs/`, quyết định tích hợp | Leader | Duyệt thay đổi scope và API trước khi hai client cập nhật |

### Phase 00 — Kế hoạch và worktree

- **Đầu ra** — Phạm vi, sitemap cho hai ứng dụng, hợp đồng HTTP, kế hoạch kiểm thử và prompt từng worker. Hai worktree sạch từ cùng mốc tài liệu.
- **Điểm duyệt** — Chủ dự án xác nhận bản Markdown trước khi bắt đầu triển khai.

### Phase 01 — Nền monorepo, API và hai client

- **Bắt đầu** — Plan đã duyệt và cả hai worktree cùng baseline.
- **Codex** tạo npm workspaces, mock API health, OpenAPI/example JSON, fixture và endpoint chọn phiên tối thiểu. Tạo project SwiftUI và trình diễn một request vào API từ Simulator. Với địa chỉ loopback, xác minh cách kết nối bằng Debug.
- **Gemini** dựng Web Vite và Design System, ba shell, route guard, trang chọn phiên và lớp fetch. Có thể chuẩn bị UI song song với API. Codex bàn giao checkpoint root + contract, Gemini tích hợp với endpoint phiên.
- **Tích hợp và DoD** — Có lockfile dùng chung. Web và iOS gọi được API cùng tiến trình. Từng build chạy qua, chọn đúng role theo client và smoke trực tiếp ở URL API. Rủi ro chính là dependency root và cấu hình Simulator. Người sở hữu xử lý ngay ở checkpoint trước khi tích hợp.

### Phase 02 — Luồng dọc Web → iOS → Web

- **Bắt đầu** — Hai client và API đã qua smoke test.
- **Codex** làm persistence, reset, quyền, tổ chức, gói, query Public, estimator, audit và hồ sơ Borrower, kèm query danh sách hồ sơ Lender cơ bản. Trên iOS, làm chọn phiên, danh mục, chi tiết, gửi và xem hồ sơ của mình.
- **Gemini** làm các trang Web P0. Thêm danh sách hồ sơ cơ bản cho Owner/Manager để thấy hồ sơ phát sinh từ iOS. Dùng DTO của API cho form, trang chi tiết và trang duyệt.
- **Tích hợp và DoD** — Chủ tổ chức gửi xác minh, Admin duyệt, Lender công bố, Web/iOS nhìn thấy gói, iOS gửi hồ sơ, Lender Web đọc cùng mã hồ sơ. Chạy T01–T10, T17–T21 theo phạm vi. Kiểm visibility sau khóa, reload và reset. Đề phòng hai client hiển thị cache cũ, làm mới dữ liệu khi mở lại danh sách.

### Phase 03 — Phân quyền, FHS và giám sát

- **Bắt đầu** — Luồng dọc đã được nghiệm thu với dữ liệu dùng chung.
- **Codex** bổ sung API nhân viên, phân công hồ sơ, snapshot, tiến độ, FHS, bằng chứng, khoản vay, thông báo và giám sát. Thêm màn hình FHS mẫu trên iOS.
- **Gemini** đầy đủ các trang Web P1, gồm compare, danh bạ, nhân sự, hồ sơ chi tiết, theo dõi khoản vay và Admin monitoring.
- **Tích hợp và DoD** — Kiểm T11–T18 và T21. Demo được phân quyền nhân viên, Borrower đọc hồ sơ của mình, Admin chỉ đọc metadata. FHS và chứng cứ minh họa theo fixture. Rủi ro chính là quyền cũ trong phiên, cần thử thao tác trực tiếp sau thu hồi và truy cập khác tổ chức.

### Phase 04 — Nghiệm thu cuối

- **Bắt đầu** — API và hai client đã tích hợp đủ P0/P1.
- **Codex** chạy hồi quy API và iOS, kiểm một luồng bằng Xcode Simulator từ cài đặt sạch, kiểm lưu snapshot, reset và cách ly borrower. Ghi lệnh Xcode thực tế.
- **Gemini** chạy kiểm thử Web, luồng phối hợp cùng iOS, kiểm responsive ở 390/768/1440 px và bàn phím, báo kết quả từng route.
- **Tích hợp và DoD** — Full gate T01–T21. Chạy thử kịch bản A/B/C và luồng ứng dụng riêng. Bàn giao một commit tích hợp có cách chạy API/Web và mở Xcode. Lỗi còn lại có bước tái hiện rõ.

## Quality gate chung

Mỗi phase đi qua Todo → Doing → Review → Done. Leader kiểm diff, quyền sửa file, hợp đồng HTTP, kết quả build, smoke hai client và test tương ứng. Bàn giao gồm hash, lệnh, kết quả, dữ liệu test, ảnh/viewport nếu có, rủi ro và hạng mục chưa xác minh. Nếu lỗi, giao đúng chủ sở hữu, tối đa hai vòng sửa rồi ghi blocker. Chỉ dùng commit tích hợp đã qua gate làm baseline kế tiếp.
