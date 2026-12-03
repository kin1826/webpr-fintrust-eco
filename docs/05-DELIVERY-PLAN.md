# Kế hoạch triển khai và phân công

**Phase 00 đang chờ duyệt.** Người dùng là người duyệt phạm vi và mở hai phiên worker. Leader giữ hợp đồng và kiểm tra kết quả. Codex phụ trách kỹ thuật, Gemini phụ trách UI. Phiên lập kế hoạch chỉ tạo tài liệu và hạ tầng Git theo yêu cầu.

| Phạm vi sửa | Chủ sở hữu | Ghi chú |
|---|---|---|
| `src/contracts/`, `src/domain/`, `src/demo/`, `src/app/`, `src/main.tsx`, cấu hình root/lockfile, `tests/` | Codex | Codex quản lý wiring route và interface. Gemini báo nhu cầu dependency hoặc route qua Leader |
| `src/ui/`, `src/assets/` | Gemini | Gemini quản lý layout, copy, CSS và asset. Codex giữ chỗ import/view sau baseline, không sửa UI của Gemini |
| `README.md`, `docs/`, quyết định tích hợp | Leader | Worker đọc và báo diff đề xuất. Khi hợp đồng đổi, Leader duyệt, Codex cập nhật type, rồi đồng bộ hai nhánh |

### Phase 00 — Tài liệu và worktree

- **Mục tiêu và đầu vào** — Master Context và workspace trống. Chốt sitemap, đề xuất demo, thiết kế hợp đồng và chia việc.
- **Đầu ra và DoD** — Markdown có link nội bộ, prompt riêng cho các phase triển khai, worktree cùng commit nền nếu quyền cho phép. Chủ dự án xác nhận trước khi mở phiên triển khai.
- **Trạng thái** — Tài liệu được chuẩn bị. Phạm vi, contract và stack chờ duyệt. Không có báo cáo test ứng dụng ở giai đoạn này.

### Phase 01 — Nền kỹ thuật và Design System

- **Bắt đầu khi** chủ dự án duyệt và hai worktree trỏ đến cùng baseline tài liệu.
- **Codex** khởi tạo app, scripts, types, provider, facade và route skeleton. Đầu tiên bàn giao commit bootstrap chạy được chứa cấu hình, interface và một entry UI stub. Leader đưa commit này lên `develop`, Gemini fast-forward trước khi kết nối.
- **Gemini** lên token/layout/components song song với bootstrap bằng CSS và module UI sở hữu. Sau bootstrap thêm shell Public, Lender, Admin, trang chọn demo và trạng thái dùng chung. Codex dùng cùng Shell props từ tài liệu, wiring route sau khi phần UI đã sẵn sàng.
- **Hợp đồng** — `useDemo()`, `Result<T>`, ma trận route và smoke seed account. Codex quản lý kỹ thuật, Gemini chỉ sửa UI. Nếu cần route adapter gọi tên page chưa tồn tại, Codex giữ placeholder trong `src/app/` đến khi Gemini bàn giao page.
- **Rủi ro/tích hợp** — Divergence ở config hoặc interface. Bootstrap nhập trước, hai nhánh phần còn lại nối vào cùng commit. Chạy build độc lập rồi kiểm tra route fallback và layout trong bản phối hợp.
- **Nghiệm thu/DoD** — Dev server lên, typecheck/lint/build qua, mở ba layout và `/demo`, thử phiên giả lập và trạng thái focus. Leader nhận commit + báo cáo và chốt baseline Phase 02.

### Phase 02 — Luồng dọc duyệt tổ chức → công bố → Marketplace

- **Bắt đầu khi** nền ứng dụng và contract v1 đã tích hợp.
- **Codex** làm seed/persistence/reset, scope/guard, tổ chức, package, Public query, estimator và audit tạo từ mutation. Bàn giao một checkpoint service để Gemini nối UI thật.
- **Gemini** làm nhóm P0 ở sitemap, form có validation, dashboard tối thiểu, màn hình quản trị tổ chức, Public/Marketplace/chi tiết/app-guide. Có thể dựng loading/empty/error bằng component props cho đến khi service sẵn sàng.
- **Hợp đồng** — DTO Public, trạng thái tổ chức và gói, query/estimator và lỗi. Codex nối route ở `src/app/`; Gemini giữ toàn bộ UI P0. Không tạo nguồn dữ liệu thứ hai hoặc logic quyền riêng trong UI.
- **Rủi ro/tích hợp** — Public thấy dữ liệu cũ hoặc gói của tổ chức bị khóa. Nhập checkpoint Codex trước, cập nhật Gemini từ cùng baseline, tích hợp hoàn chỉnh rồi chạy kiểm thử T01–T10 và T15–T18. Các phần chưa được phép tích hợp phải ở nhánh worker.
- **Nghiệm thu/DoD** — Trình bày được kịch bản A qua một app, reload giữ thay đổi, reset trở về seed, gói ẩn chính xác. Có bằng chứng build, test, route và bàn giao.

### Phase 03 — Chiều sâu lender, so sánh và giám sát

- **Bắt đầu khi** Phase 02 đã qua gate và nhánh được đồng bộ commit tích hợp.
- **Codex** hiện thực lời mời, thay đổi quyền, hồ sơ, phân công/tiến độ, khoản vay/kỳ trả, thông báo và API giám sát. Cố định output tổ chức/gói công khai cho directory và compare.
- **Gemini** làm các route P1, gồm compare, directory, hồ sơ/FHS, nhân viên, hoạt động và admin monitoring. Dùng chung shell, form, status, table từ phase trước.
- **Hợp đồng** — Session phải đọc quyền hiện hành, hồ sơ giữ snapshot, quyền staff theo phân công, Admin đọc metadata chứng cứ. Phần UI và phần mock chạy song song sau khi chốt DTO. Kết nối khi Codex bàn giao method chạy được.
- **Rủi ro/tích hợp** — Đổi vai trò gây state cũ hoặc rò rỉ qua deep link. Ưu tiên nhập service và unit tests trước. Sau kết nối thử với hai tổ chức, session bị thu hồi và hồ sơ thiếu assessment.
- **Nghiệm thu/DoD** — T11–T16, T18 và các regression T01–T10 đạt. Kịch bản B và C chạy được. Build tích hợp, screenshot và báo cáo bàn giao hoàn chỉnh.

### Phase 04 — Nghiệm thu và chạy thử demo

- **Bắt đầu khi** mọi route P0/P1 đã tích hợp.
- **Codex** chọn các kịch bản hồi quy ưu tiên để tự động hóa, chạy full gate và sửa lỗi thuộc logic. **Gemini** kiểm tra ba viewport, bàn phím, copy và trạng thái. Hai nhánh sửa song song theo quyền file rồi chạy lại trên commit tích hợp.
- **Hợp đồng** — Dùng seed và script trong [kế hoạch kiểm thử](07-TEST-AND-DEMO.md). Mọi sửa đổi interface đi qua Leader.
- **Rủi ro/tích hợp** — Dữ liệu còn sót từ buổi chạy trước. Kiểm thử ở trạng thái seed, sau reload và sau reset. Leader chạy lại các thao tác quyết định trên commit đã tích hợp.
- **Nghiệm thu/DoD** — Full gate T01–T18, chạy thử ba kịch bản, có commit baseline và bằng chứng. Bản demo chạy local từ một lệnh dev hoặc preview theo README chạy app lúc đó.

## Quality gate chung

Mỗi phase đi qua Todo → Doing → Review → Done. Leader kiểm diff theo ownership, đối chiếu interface, chạy lại test trọng yếu và xác minh commit tích hợp. Báo cáo ghi commit hash, file, kết quả lệnh, kết quả UX và giới hạn. Nếu lỗi, giao đúng chủ file, tối đa hai vòng sửa rồi ghi blocker cụ thể để người quản lý quyết định. Việc chưa xác minh giữ ở Review hoặc Blocked. Chỉ phase đã tích hợp và qua gate mới làm baseline kế tiếp.
