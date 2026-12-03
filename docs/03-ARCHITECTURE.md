# Kiến trúc

FinTrust dùng một monorepo. Web và iOS chạy độc lập và giao tiếp qua cùng hợp đồng JSON của API. Mỗi client có UI, trạng thái và build riêng. API sở hữu fixture, quyền, quy tắc và dữ liệu thay đổi trong demo.

```mermaid
flowchart LR
  Web[Web React] -->|HTTP JSON| Api[Mock API]
  Ios[iOS SwiftUI] -->|HTTP JSON| Api
  Api --> Rules[Xác thực demo và nghiệp vụ]
  Rules --> Store[Snapshot JSON cục bộ]
  Seed[Dữ liệu tổng hợp] --> Store
```

| Vị trí dự kiến | Trách nhiệm |
|---|---|
| `apps/web/` | Web Vite, React, TypeScript, React Router. Public, Lender và Admin |
| `apps/ios/FinTrust.xcodeproj` | App người vay với SwiftUI và URLSession. Scheme dự kiến `FinTrust` |
| `services/api/` | Mock API Node.js/TypeScript, quyền theo phiên, fixture, file lưu snapshot. Vitest cho logic và API |
| `packages/contracts/` | Hợp đồng JSON dùng chung. Checkpoint đầu tạo OpenAPI, example response và type TypeScript cần thiết. Swift dùng Codable theo cùng schema |
| `docs/` | Tài liệu và prompt của Leader |
| `package.json` và lockfile ở root | npm workspaces cho Web, API và contracts. iOS build bằng Xcode |

## Chạy demo sau khi triển khai

- Dự kiến `npm ci`, `npm run dev:api` trên cổng 4000 và `npm run dev:web` trên cổng 5173. Web gọi đường dẫn tương đối `/api/v1` qua Vite proxy. Nếu build tĩnh, cấu hình fallback của client về `index.html` và proxy riêng cho API.
- Mở `apps/ios/FinTrust.xcodeproj`, chọn scheme `FinTrust` và iPhone Simulator, nhấn Run. Simulator chạy trên cùng Mac gọi base URL mặc định `http://127.0.0.1:4000/api/v1` qua cấu hình Debug cục bộ. Gemini iOS xác minh cấu hình truy cập HTTP trong Debug. Codex cung cấp base URL và smoke API. Thiết bị iPhone vật lý và phát hành App Store thuộc bước sau.
- Web và iOS giữ token demo riêng. API trả session từ token và tra quyền hiện hành cho từng request. Web giữ token theo tab, iOS giữ token trong bộ nhớ phiên demo. API xử lý cấp quyền, kiểm tra scope và lỗi chuẩn. Cả hai client làm mới từ API khi quay lại màn hình hoặc có thao tác cập nhật.
- Lưu snapshot JSON có schemaVersion và revision tại thư mục runtime được gitignore. Xếp hàng thao tác ghi trên một tiến trình API và thay file atomically, sau đó mới trả thành công. Snapshot hỏng phục hồi seed có ghi log. Reset do Admin xác nhận, phục hồi seed và vô hiệu hóa token cũ, hai client xử lý hết phiên bằng cách quay lại màn hình chọn tài khoản.
