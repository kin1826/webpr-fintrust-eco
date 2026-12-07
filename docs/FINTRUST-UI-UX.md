# FinTrust · Quy chuẩn UI/UX

Áp dụng cho Web công khai, Lender Portal, Admin Portal và iOS. Đọc quy chuẩn chung và mục của màn hình được giao. Phạm vi sửa theo từng lượt, bắt đầu từ hai Trang chủ. Khi chỉnh một màn hình, ưu tiên token và component dùng chung, giữ tương thích với những màn hình chưa đến lượt.

## 1. Định hướng

- Modern FinTech, tối giản, chuyên nghiệp và đáng tin cậy. Ưu tiên giao diện phẳng, viền nhẹ, bố cục rõ và bo góc vừa phải.
- Tỷ lệ thị giác tham chiếu khoảng **60% trắng/slate sáng, 30% navy, 10% emerald**. Navy nhận diện thương hiệu. Emerald dành cho điểm nhấn và tương tác.
- Dùng tiếng Việt ngắn, gọi tên tác vụ và trạng thái theo cách người dùng hiểu. Đặt hành động chính nổi bật theo ngữ cảnh. Giữ nhãn **Mô phỏng** ở dữ liệu hoặc giao dịch có thể bị hiểu là thật.
- Hạn chế gradient, kính mờ, bóng đậm và hiệu ứng trang trí. Tránh ngôn ngữ hình ảnh kiểu Crypto/Web3 và số liệu minh họa thiếu nguồn.

## 2. Token màu và bề mặt

Web ánh xạ vào `apps/web/src/styles/tokens.css`. iOS ánh xạ sang `apps/ios/FinTrust/DesignSystem/BrandTokens.swift`. Dùng token ngữ nghĩa trong component. Giữ alias tương thích nếu repo đang dùng tên khác. Mọi bổ sung màu thương hiệu cần được Leader chốt trước.

```css
:root {
  --primary: #0F172A;
  --primary-hover: #1E293B;
  --secondary: #059669;
  --secondary-hover: #047857;
  --accent: #34D399;
  --secondary-light: #ECFDF5;

  --background: #F8FAFC;
  --surface: #FFFFFF;
  --surface-muted: #F1F5F9;
  --border: #E2E8F0;
  --border-strong: #CBD5E1;

  --text-primary: #0F172A;
  --text-body: #334155;
  --text-secondary: #64748B;
  --text-muted: #94A3B8;
  --text-inverse: #FFFFFF;

  --success: #047857;
  --success-background: #ECFDF5;
  --warning: #B45309;
  --warning-background: #FFFBEB;
  --danger: #DC2626;
  --danger-background: #FEF2F2;
  --info: #2563EB;
  --info-background: #EFF6FF;
  --focus-ring: #059669;

  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 4px 12px rgba(15, 23, 42, 0.08);
}
```

## 3. Kiểu chữ và khoảng cách

Web dùng **Be Vietnam Pro**, fallback **Inter**, rồi `sans-serif`. iOS dùng Be Vietnam Pro khi dự án đã cấu hình font. Nếu chưa có, dùng font hệ thống với cùng cấp bậc chữ và ghi rõ fallback. iOS dùng Dynamic Type theo vai trò chữ.

| Thành phần | Cỡ cơ sở trên Web | Weight |
|---|---:|---:|
| Tiêu đề trang | 28–32 px | 700 |
| Tiêu đề khối | 20–24 px | 600 |
| Tiêu đề thẻ | 16–18 px | 600 |
| Nội dung | 14–16 px | 400 |
| Chú thích | 12–13 px | 400 |
| Nút | 14 px | 500–600 |

Thang khoảng cách **4 / 8 / 12 / 16 / 24 / 32 / 48 / 64**. Padding thẻ 16–24, khoảng cách giữa component 12–16, giữa các khối 32–48, padding nội dung dashboard 24–32. Dùng đơn vị tương ứng trên từng nền tảng và cho nội dung mở rộng khi người dùng tăng cỡ chữ.

## 4. Component, tương tác và chuyển động

| Thành phần | Quy chuẩn |
|---|---|
| Nút | Primary Navy, chữ trắng. CTA Emerald Dark `#047857`, chữ trắng. Secondary nền trắng, viền Slate. Bo 6 px. |
| Input, dropdown | Nền trắng, viền Border Strong, focus Emerald. Label nhìn thấy. Dropdown và input bo 6 px. |
| Card, modal | Nền trắng, viền 1 px, bo 8 px. Card dùng bóng nhẹ khi cần phân cấp. Modal có nút đóng và quản lý tiêu điểm bàn phím. |
| Bảng | Nền trắng, đầu bảng Light Slate, phân cách nhẹ, khung bo 6 px. Ưu tiên đọc được trên màn hẹp. |
| Badge | Màu ngữ nghĩa đi kèm chữ mô tả trạng thái, bo 4 px. |
| Header, sidebar | Bo 0 px. Sidebar Navy hoặc trắng theo ngữ cảnh. |
| Biểu tượng | Lucide nhất quán về stroke trên Web. SF Symbols tương ứng cho điều hướng native trên iOS. |

- Giữ hành vi cuộn tự nhiên. Web có thể reveal **tối đa một nhóm nội dung trên Trang chủ**, một lần khi vào vùng nhìn, dùng opacity và dịch nhẹ **8–12 px trong 180–250 ms**. Hiển thị nội dung ngay nếu hiệu ứng không chạy. Tắt reveal khi `prefers-reduced-motion` bật. Tránh parallax, ghim hay chiếm quyền cuộn.
- iOS ưu tiên chuyển động native, tôn trọng **Reduce Motion**. Dùng Liquid Glass có sẵn cho điều hướng/thanh công cụ trên iOS 26 khi phù hợp. Dùng SwiftUI tương ứng trên iOS 17–18. Giữ bề mặt nội dung phẳng theo design system.
- Đảm bảo tương phản **WCAG AA**, focus nhìn thấy, thao tác bằng bàn phím hoặc công nghệ trợ năng. Dùng chữ cùng màu để biểu đạt trạng thái. Dành Text Muted cho thông tin phụ.
- Mỗi khối có dữ liệu từ API cần xử lý **đang tải, rỗng, lỗi và thử lại** khi phù hợp. Thông tin đã tải ở khối khác vẫn dùng được. Hiển thị đúng dữ liệu và quyền từ phiên hiện tại.

## 5. Lượt hiện tại · Hai Trang chủ

**Mốc đối chiếu** `develop` cục bộ, commit `c4969ee`. Giữ API, xác thực, quyền và luồng vay hiện có. Phần triển khai thuộc hai worker Web và iOS.

### Trang chủ Web

- **Worktree** `fintrust-worktree-gemini`. Bắt đầu từ `apps/web/src/pages/public/HomePage.tsx` và `apps/web/src/styles/tokens.css`. Sửa Trang chủ tại `/`, style dành cho màn và các token cần dùng lại. Chỉ đọc layout, thẻ gói hoặc API client khi cần xác minh.
- **Thứ tự nội dung** Hero sáng với tiêu đề đề xuất **Tìm gói vay phù hợp** và ô tìm kiếm → tối đa 3 gói nổi bật từ API hiện tại → quy trình vay và lối vào hướng dẫn app → lối vào dành cho tổ chức → FAQ cần thiết.
- **Hành vi cần giữ** Tìm kiếm có từ khóa đi tới `/loans?q=…`, ô trống đi tới `/loans`. Gói nổi bật dẫn đến đúng chi tiết gói. Hướng dẫn app ở `/app-guide`. Đăng nhập và đăng ký tổ chức dùng `/login` và `/register`.
- **Nghiệm thu** Desktop và mobile khoảng 375 px, tìm có từ khóa và ô trống, mở đúng gói, tải/rỗng/lỗi, Tab và Enter, reduced motion, kiểm tràn ngang. Chạy typecheck và build. Bàn giao `reports/home-redesign-web.md`.

### Trang chủ iOS

- **Worktree** `fintrust-worktree-gemini-ios`. Bắt đầu từ `apps/ios/FinTrust/App/RootTabView.swift` và `apps/ios/FinTrust/DesignSystem/BrandTokens.swift`. Chỉ tra phần session, điều hướng và state liên quan trong `AppState.swift`. Sửa view Trang chủ và phần điều hướng hoặc token trực tiếp phục vụ màn này.
- **Điều hướng đề xuất** Thêm Trang chủ làm tab đầu. Sau đăng nhập thông thường, mở Trang chủ. Giữ các tab Gói vay, Hồ sơ, Sức khỏe và Tài khoản, cùng các luồng đã có điểm đến riêng. Khách thấy lối vào đăng nhập và khám phá gói.
- **Thứ tự nội dung** Header gọn → một thẻ **Việc cần làm tiếp** theo trạng thái → FHS tổng khi có → hồ sơ gần nhất → lối vào gói vay. Các bước tương ứng dẫn đến xác thực CCCD, liên kết ngân hàng, chi tiết hồ sơ chờ ký, theo dõi hồ sơ hoặc khám phá gói.
- **Nghiệm thu** Khách, tài khoản mới, đã liên kết có FHS, hồ sơ chờ ký, đã giải ngân và đổi tài khoản. Kiểm đường dẫn CTA, Dynamic Type, VoiceOver và Reduce Motion. Chạy build và test Simulator liên quan. Ghi phiên bản iOS thực tế đã chạy và phần fallback chưa kiểm nếu thiếu runtime. Bàn giao `reports/home-redesign-ios.md`.

## 6. Cách giao việc và bàn giao

Dùng skill `frontend-design` và `ui-ux-pro-max` nếu có trong phiên. Lấy thông số thiết kế từ file này và quy tắc phạm vi từ `AGENTS.md`. Mỗi báo cáo gồm ảnh trước/sau ở kích thước hoặc thiết bị đã kiểm, file đã đổi, lệnh và kết quả test, mục chưa kiểm và blocker nếu có.

Prompt chỉ cần một dòng vai trò, một đoạn ngắn nêu màn hình và đường dẫn mục cần đọc, rồi đoạn kết bắt buộc trong `AGENTS.md`. Mẫu dưới đây dùng cho Web. Với iOS, đổi tiền tố thành `IOS` và dẫn mục **Trang chủ iOS**.

```text
WEB
Làm Trang chủ Web theo docs/FINTRUST-UI-UX.md, mục 5. Phạm vi, file bắt đầu, contract cần giữ và tiêu chí test nằm trong mục đó. Bàn giao theo mục 6.

Chỉ đọc file và đoạn code liên quan trực tiếp đến task. Bắt đầu từ các đường dẫn được nêu, tìm theo tên hàm/route/màn hình nếu cần. Không quét cả repo hoặc mở lại lịch sử chat Codex/Antigravity để lấy bối cảnh. Nếu thiếu thông tin, hỏi Leader đúng điểm đó; nếu cần mở rộng, chỉ đọc phần phục vụ việc xác minh. Báo cáo ngắn các file đã sửa, test đã chạy và phần chưa kiểm tra.
```
