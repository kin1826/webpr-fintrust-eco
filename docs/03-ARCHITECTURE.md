# Kiến trúc

Repository bắt đầu trống. Sau duyệt, khởi tạo một SPA với Vite, React, TypeScript và React Router. Dùng CSS tokens/component styles và npm. Vitest dùng cho logic, Playwright dùng cho các hành trình chính ở giai đoạn nghiệm thu. Chốt phiên bản trong commit nền và lockfile khi khởi tạo. Một SPA phù hợp với demo chạy cùng origin, dữ liệu nằm trong trình duyệt, build tĩnh. Khi triển khai trên static host cần cấu hình SPA fallback về `index.html` để mở sâu hoặc tải lại route trực tiếp. Môi trường trình diễn mặc định chạy local.

```mermaid
flowchart LR
  Public[Public Website] --> Router[Router và UI]
  Lender[Lender Portal] --> Router
  Admin[Admin Portal] --> Router
  Router --> Hooks[Provider và hooks]
  Hooks --> Service[DemoService]
  Service --> Rules[Quyền, validation và nghiệp vụ]
  Service --> Store[Store trong trình duyệt]
  Seed[Dữ liệu giả lập] --> Store
  Store <--> Storage[localStorage]
```

## Cấu trúc dự kiến

| Vị trí | Trách nhiệm |
|---|---|
| `src/main.tsx`, `src/app/`, `src/demo/` | Bootstrap, route mapping, guard, provider và service |
| `src/contracts/` | Types, DTO, cấu trúc lỗi, API của mock service |
| `src/domain/` | Chính sách quyền, hiển thị công khai, validation, máy tính khoản trả |
| `src/ui/pages/`, `src/ui/components/`, `src/ui/styles/` | Màn hình, layout, Design System |
| `src/assets/` | Asset được phép dùng trong UI |
| `tests/unit/`, `tests/e2e/` | Kiểm thử logic và kịch bản |
| `docs/` | Nguồn điều phối và hợp đồng, Leader sở hữu |

## Trạng thái dữ liệu và route

- `DemoProvider` mở một store trên client. `useDemo()` trả về `ready`, `revision`, `session`, `service`. Page query theo `revision` và render các trạng thái. Thiết lập filter, modal và compare tray dùng UI state, bộ lọc tìm kiếm có thể lưu qua URL.
- Mock service dùng Promise và cùng kiểu kết quả cho query/mutation. Auth giả lập chọn một ID tài khoản seed, tra năng lực từ membership hiện tại ở mỗi lệnh. Guard trang và action UX dùng thông tin quyền từ service. Service kiểm tra lại vai trò, membership, tài nguyên và phạm vi tổ chức trước khi đọc hoặc ghi. Frontend demo có dữ liệu seed trong bundle, môi trường thật cần kiểm tra ở Backend.
- Khóa lưu trữ `fintrust.demo.v1` chứa schemaVersion, revision, session và dữ liệu được phép lưu. Một mutation tạo snapshot mới, ghi thành công rồi mới phát revision. Nếu lưu lỗi, trả về `STORAGE_ERROR` và giữ snapshot trước. Snapshot hỏng hoặc sai schema đưa về dữ liệu seed với thông báo khôi phục. Reset phục hồi seed, xóa phiên và lựa chọn UI, quay về `/demo`. Trình diễn chuẩn dùng một tab. Nếu có tab thứ hai, listener chỉ đồng bộ bản đã được lưu, môi trường demo không bảo đảm hai thao tác ghi đồng thời giữa các tab.
- Public query lấy DTO từ một hàm kiểm tra gói công khai. Route, Featured, Marketplace, compare và danh bạ dùng chung quy tắc. Sau khi tích hợp Backend, thay adapter của service và giữ DTO phù hợp, auth và quyền thực thi ở server.
