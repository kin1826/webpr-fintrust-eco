# FinTrust · Hai Trang chủ khám phá gói vay

## Mục tiêu

Khách mở Web `/` hoặc tab **Trang chủ** trên iOS có thể tìm gói, xem các lựa chọn nổi bật và mở điều kiện của từng gói ngay. Người đã đăng nhập trên iOS vẫn có lối vào việc cần làm, sức khỏe tài chính và hồ sơ của mình sau phần khám phá.

Kế hoạch này cập nhật thứ tự nội dung, cách trình bày ô tìm và chuyển động cho hai Trang chủ ở lượt hiện tại. Dùng bảng màu, kiểu chữ, khoảng cách và quy chuẩn trợ năng hiện hành. [Quy chuẩn UI/UX FinTrust](../FINTRUST-UI-UX.md)

## Đội và điểm bắt đầu

| Vai trò | Worktree và HEAD quan sát ngày 08/12/2026 | Sở hữu | Trạng thái |
|---|---|---|---|
| Leader · Codex | `fintrust-pr` · `develop` · `d438d82` | Kế hoạch chung, nghiệm thu và tích hợp | Kế hoạch đã soạn |
| `WEB` · Antigravity Web | `fintrust-worktree-gemini` · `feat/demo-gemini` · `12afd34` | Trang chủ Web và kiểm thử liên quan | Chờ giao |
| `IOS` · Antigravity iOS | `fintrust-worktree-gemini-ios` · `feat/demo-gemini-ios` · `20f7601` | Trang chủ iOS và kiểm thử liên quan | Chờ giao |

Hai worktree worker đã có thay đổi cục bộ, kể cả các file Trang chủ. HEAD chỉ xác định mốc Git. Worker chụp trạng thái đầu lượt bằng `git status --short --branch` và đối chiếu diff hiện có trước khi sửa. Tiếp tục từ bản đang làm trong worktree được giao. Khi bàn giao, ghi rõ phần thay đổi của lượt này để Leader duyệt và tích hợp. [Quy trình Git](../06-GIT-WORKFLOW.md)

## Giao diện chung

| Vị trí | Nội dung và hành vi |
|---|---|
| Mở đầu | Tiêu đề **Tìm gói vay phù hợp**, nhãn **Tên gói vay hoặc tổ chức cho vay**, một ô tìm và nút chính **Tìm gói vay**. Gửi từ khóa đã bỏ khoảng trắng đầu/cuối. Tìm trống mở danh mục gói vay. |
| Ngay sau phần mở đầu | **Gói vay nổi bật**, tối đa ba gói công khai. Giữ phần mở đầu gọn để người dùng thấy danh sách sớm. Mỗi thẻ cho thấy tên gói, tổ chức cho vay nếu có tên hiển thị, lãi suất `%/năm`, hạn mức VND, kỳ hạn theo tháng và **Xem điều kiện vay** dẫn tới đúng gói. Có **Xem tất cả gói vay**. Trên Web, tiếp tục từ danh mục để chọn gói và **So sánh lựa chọn** bằng luồng hiện có. iOS dùng cùng thứ tự trường trên các thẻ để người dùng đối chiếu, phần so sánh chuyên biệt để lượt sau. |
| Sau danh sách | **Quy trình vay** gồm ba bước ngắn **Tìm gói vay → Xem điều kiện vay → Nộp và theo dõi hồ sơ**. Web giữ lối vào hướng dẫn app, tổ chức và FAQ bên dưới. iOS đặt **Việc cần làm tiếp**, FHS tổng và hồ sơ gần nhất sau phần khám phá, ưu tiên nội dung cá nhân khi đã đăng nhập. |
| Màu và tương tác | Nền trắng ở chế độ sáng, Navy `#0F172A`, Emerald `#047857` cho nút chính và Slate `#F1F5F9` cho ô tìm. Ô tìm có nhãn nhìn thấy, khoảng đệm và phản hồi focus bằng đổi sắc nền hoặc vòng gọn. Web dùng màu, nền hoặc mũi tên khi hover menu, nút dạng link và thẻ, bỏ gạch chân và giữ `:focus-visible`. iOS dùng phản hồi chạm native, vùng chạm tối thiểu 44 pt và màu thích ứng chế độ tối. |
| Chuyển động | Mở đầu chạy nhẹ khi mở màn. Khối gói vay và khối quy trình chuyển lên 8–12 px/pt trong khoảng 220 ms khi đi vào vùng nhìn, mỗi khối một lần mỗi lần mở màn. Khối đã nằm trong vùng nhìn có thể chạy ngay lúc mở. Tải dữ liệu, quay lại vị trí vừa cuộn hoặc đổi cỡ chữ không làm chạy lại khối đã xuất hiện. Nội dung, nút, bàn phím và trợ năng dùng được ngay. Reduce Motion hiển thị ngay vị trí cuối và bỏ chuyển động. |

### Dữ liệu và nội dung hiển thị

- Dùng nguồn danh mục mẫu sẵn có trong từng client. Khi chạy thử chung với API local có dữ liệu mẫu, đối chiếu cùng ID gói và cùng thông số trên hai màn. Khi chạy fixture offline riêng, ghi rõ fixture đang dùng và kiểm nhất quán trong từng nền tảng.
- Bỏ `Demo`, `Dữ liệu mẫu`, `Mô phỏng`, tên chế độ, ID và thông báo lỗi kỹ thuật khỏi nội dung nhìn thấy ở hai Trang chủ. Dọn `Demo` trong tên gói, tổ chức và tên hiển thị của tài khoản ở lớp trình bày Trang chủ. Giữ ID và bản ghi gốc. Khi thiếu tên tổ chức, ẩn dòng tổ chức thay vì đưa ID ra giao diện.
- Dùng câu chữ theo tác vụ và dữ liệu có sẵn. Trạng thái tải, rỗng, lỗi và **Thử lại** chỉ ảnh hưởng khối gói vay. Những màn giao dịch bên ngoài Trang chủ tiếp tục hiển thị thông tin trạng thái theo quy chuẩn hiện có.
- Phạm vi là hai Trang chủ cùng phần nối trực tiếp sang danh mục và chi tiết. API, xác thực, hợp đồng dữ liệu, nguồn fixture và màn hình khác nằm ngoài phạm vi triển khai. Khi cần đổi phần dùng chung ngoài phạm vi, báo Leader kèm lý do và điểm ảnh hưởng.

## Triển khai và nghiệm thu

| Mốc | Web | iOS |
|---|---|---|
| 1 · Bố cục và hành trình chính, làm song song | Dùng `HomePage.tsx`, `home.css` và `v2Phase04Client.public.listPackages`. Nếu cần chỉnh menu hoặc footer, giới hạn thay đổi `PublicLayout.tsx` vào `/`. Từ khóa đi `/loans?q=…`, tìm trống đi `/loans`, thẻ đi `/loans/:packageId` và lối vào so sánh dùng `/loans/compare`. | Dùng `BorrowerHomeView.swift`, token trong `BrandTokens.swift`, danh mục công khai và `refreshPackages()` trong `AppState.swift`. Tìm chuyển sang tab **Gói vay** với `searchText` tương ứng, tìm trống xóa từ khóa cũ. Mở thẻ vào `PackageDetailView` của đúng gói qua điều hướng hiện có hoặc bổ sung đích hẹp trong `RootTabView.swift`. |
| 2 · Kiểm thử theo nền tảng, làm song song | Kiểm Chrome ở 1440 px và khoảng 375 px. Dùng chuột, Tab và Enter để mở gói và tìm. Thử đi từ Trang chủ sang danh mục, chọn hai gói và mở màn so sánh. Kiểm không tràn ngang, hover, focus, tải/rỗng/lỗi/thử lại, từ khóa tiếng Việt và tìm trống. Chạy typecheck, lint, build và kiểm thử Trang chủ liên quan. | Kiểm trên Simulator tiêu chuẩn và màn nhỏ nếu có. Dùng khách và tài khoản đã đăng nhập. Kiểm chi tiết, tìm, tải/rỗng/lỗi/thử lại, Dynamic Type lớn, nhãn VoiceOver, quay lại Trang chủ và lối vào hồ sơ. Chạy build và test liên quan của scheme `FinTrust`. Ghi runtime thực tế và giới hạn kiểm tra. |
| 3 · Review chung, sau khi hai worker bàn giao | Leader mở hai màn cạnh nhau và đối chiếu thứ tự, tên hành động, thông số và đích điều hướng. Xem video cuộn từ đầu đến hết quy trình, cuộn ngược và cuộn lại để kiểm chạy một lần. Bật Reduce Motion và thử mở gói, tìm ngay. Leader duyệt diff từng nhánh rồi tích hợp theo quy trình Git. | Cùng bộ tiêu chí, với tương tác chạm và màn hình iOS. Kiểm việc cần làm, FHS và hồ sơ vẫn mở đúng cho tài khoản đã đăng nhập. |

Mỗi worker bàn giao ảnh lúc mở màn, video cuộn ngắn và báo cáo theo thư mục `reports/gemini-web/` hoặc `reports/gemini-ios/`. Báo cáo ghi mốc ban đầu, danh sách file/diff thuộc lượt này, cách chạy cùng nguồn dữ liệu, lệnh và kết quả kiểm đã chạy, phần chưa kiểm, blocker và hash bàn giao nếu có commit chỉ chứa phần việc đã xác định. [Quy ước báo cáo](../prompts/README.md)

## Prompt cho Antigravity Web

```text
WEB
Làm lượt đồng bộ Trang chủ khám phá gói vay cho Web `/` trong fintrust-worktree-gemini. Đọc ../fintrust-pr/AGENTS.md và ../fintrust-pr/docs/leader/home-catalog-plan.md. Áp dụng phần Giao diện chung và đầu việc Web. Bắt đầu từ apps/web/src/pages/public/HomePage.tsx và apps/web/src/styles/home.css. Giữ các thay đổi có sẵn, tiếp tục từ bản hiện tại và ghi rõ phần diff của lượt này.

Ưu tiên tiêu đề, ô tìm nền Slate không viền, nút Tìm gói vay và thẻ gói vay ngay bên dưới. Làm sạch chữ hiển thị, bỏ gạch chân hover, giữ focus bàn phím và dùng đường dẫn tìm, so sánh, chi tiết hiện có. Mở đầu xuất hiện mềm. Khi cuộn, cả Gói vay nổi bật và Quy trình vay dịch lên nhẹ, mỗi khối một lần. Kiểm tương tác ngay cả khi bật Reduce Motion.

Chỉ đọc và sửa phần liên quan đến Trang chủ Web trong apps/web, kèm kiểm thử và báo cáo. Dùng token sẵn có. Báo Leader nếu cần sửa ngoài phạm vi. Kiểm desktop 1440 px và mobile khoảng 375 px. Bàn giao ảnh mở trang, video cuộn, lệnh chạy, kết quả test và giới hạn còn lại theo kế hoạch.
```

## Prompt cho Antigravity iOS

```text
IOS
Làm lượt đồng bộ Trang chủ khám phá gói vay cho tab Trang chủ trong fintrust-worktree-gemini-ios. Đọc ../fintrust-pr/AGENTS.md và ../fintrust-pr/docs/leader/home-catalog-plan.md. Áp dụng phần Giao diện chung và đầu việc iOS. Bắt đầu từ apps/ios/FinTrust/Features/Home/BorrowerHomeView.swift và tái dùng danh mục công khai, searchText, PackageDetailView cùng các token SwiftUI sẵn có. Giữ các thay đổi có sẵn và ghi rõ phần diff của lượt này.

Đưa ô tìm, nút Tìm gói vay và tối đa ba thẻ gói vay lên đầu màn cho cả khách lẫn người đã đăng nhập. Tìm mở tab Gói vay với từ khóa đã nhập. Chạm thẻ mở điều kiện của đúng gói. Làm sạch chữ hiển thị trên Trang chủ. Đặt việc cần làm, FHS tổng và hồ sơ gần nhất sau phần khám phá, giữ các đích đến hiện có. Cho Gói vay nổi bật và Quy trình vay dịch lên nhẹ khi cuộn, mỗi khối một lần, tôn trọng Reduce Motion.

Chỉ đọc và sửa phần liên quan đến Trang chủ iOS trong apps/ios, kèm kiểm thử và báo cáo. Báo Leader nếu cần sửa ngoài phạm vi. Kiểm khách, tài khoản đã đăng nhập, Dynamic Type lớn và các hành trình trong kế hoạch trên Simulator. Bàn giao ảnh mở màn, video cuộn, lệnh chạy, kết quả test và giới hạn còn lại.
```
