# Kế hoạch điều phối demo

Web và iOS là hai ứng dụng riêng. Hai phiên Gemini Antigravity làm toàn bộ giao diện. Codex chuẩn bị API và nền kỹ thuật để cả hai dùng chung dữ liệu. Leader duyệt hợp đồng, hợp nhất và nghiệm thu. Chọn đúng worktree và bản giao việc trong [danh sách ba bản phân công](prompts/README.md).

| Phiên | Tệp có quyền sửa | Điểm bàn giao |
|---|---|---|
| Codex | `services/api/`, `packages/contracts/`, cấu hình cấp repo, scripts tích hợp, `reports/codex/` | Hợp đồng, fixture preview, API chạy local, kết quả smoke và baseline cho hai UI |
| Gemini Web | `apps/web/`, `reports/gemini-web/` | Toàn bộ Web, client HTTP, test Web và cách chạy khi UI hoàn thành |
| Gemini iOS | `apps/ios/`, `reports/gemini-ios/` | Project Xcode, UI SwiftUI, client HTTP, Liquid Glass và fallback |
| Leader | `README.md`, `docs/`, nhánh tích hợp | Chấp nhận thay đổi API, điều phối checkpoint và xác minh luồng demo |

Codex là người cập nhật lockfile chung. Nếu Web cần dependency, Gemini báo tên, lý do và phiên bản trong checkpoint hoặc report. Thay đổi hợp đồng do Leader xác nhận, Codex cập nhật OpenAPI và fixture, rồi hai phiên Gemini cập nhật theo cùng commit.

## Các mốc và điều kiện dừng

| Mốc | Codex | Gemini Web | Gemini iOS |
|---|---|---|---|
| A. Chuẩn bị song song | Ưu tiên 1–4. Checkpoint contract/fixture và chạy API từ một lệnh | Ưu tiên 1–4. Scaffold, Design System, màn hình P0 và trạng thái chọn vai trò | Ưu tiên 1–4. Project SwiftUI, navigation, Liquid Glass/fallback và màn hình P0 |
| B. Nối dữ liệu | Ưu tiên 5–7. Nghiệp vụ tổ chức/gói, Borrower, session, reset và seed | Ưu tiên 5. Nối phiên Web, danh mục, Admin, Lender và danh sách hồ sơ | Ưu tiên 5. Nối phiên iOS, danh mục và gửi/theo dõi hồ sơ |
| C. Hoàn thành UI | Ưu tiên 8–9. API P1 và smoke hồi quy | Ưu tiên 6–8. Hoàn thiện chi tiết P1, responsive/bàn phím và UI hoàn thành | Ưu tiên 6–8. FHS, accessibility và kiểm Glass/fallback |
| D. Nghiệm thu tích hợp | Ưu tiên 10. Báo cách chạy và bằng chứng API | Ưu tiên 9–10. Thử chung, report và cách test Web | Ưu tiên 9–10. Thử chung, report và cách test Xcode |

Hai Gemini bắt đầu từ sitemap và các tình huống mô tả trong Markdown. Dùng preview fixture cục bộ để dựng lớp hiển thị. Khi Codex bàn giao fixture, đối chiếu lại kiểu và dữ liệu. Ở mục 5, chỉ tiếp tục khi có checkpoint API thật của demo và smoke được đầu vào cần dùng. Nếu thiếu, chốt phần mục 4, viết report và đợi checkpoint. Không mở mục sau khi mục trước đang bị chặn.

## Tiêu chí nghiệm thu

- P0 chạy xuyên suốt qua Web và iOS. Lender công bố gói, iOS đọc cùng gói và gửi một hồ sơ, Lender Web thấy đúng mã hồ sơ.
- UI Web có trạng thái tải, rỗng, lỗi và thiếu quyền. Kiểm ở 390, 768 và 1440 px.
- UI iOS mở bằng Xcode, dùng Liquid Glass trên iOS 26 trở lên và giao diện native fallback trên iOS 17–18. Kiểm trên hai nhóm runtime nếu có, ghi rõ runtime chưa chạy. Layout, nội dung và thao tác chính giữ nguyên ở cả hai nhánh hiển thị.
- Mỗi phiên bàn giao report theo từng lần chạy. Hai report UI bổ sung hướng dẫn test khi đã hoàn thành giao diện.
