# PROJECTED_DTI trong xét duyệt khoản vay

`PROJECTED_DTI` kiểm tra tỷ lệ nghĩa vụ trả nợ sau khi cộng khoản vay đang xét. DTI bên trong FTS chỉ lấy nghĩa vụ trả nợ hiện có để tính thành phần **Khả năng trả nợ** của `FTS-DEMO-0.2`.

| Phép kiểm tra | Công thức | Dùng ở đâu |
| --- | --- | --- |
| DTI của FTS | Nghĩa vụ trả nợ hiện tại ÷ thu nhập ròng tháng × 100% | Quy đổi điểm Khả năng trả nợ |
| `PROJECTED_DTI` | (Nghĩa vụ trả nợ hiện tại + tiền trả kỳ đầu của khoản vay mới) ÷ thu nhập ròng tháng đã xác minh × 100% | So ngưỡng phần trăm của gói vay |
| `PROJECTED_OBLIGATION` | Nghĩa vụ trả nợ hiện tại + tiền trả kỳ đầu của khoản vay mới | So trần VND mỗi tháng của gói vay |

Cả hai phép kiểm của Smart Contract dùng khoản trả kỳ đầu từ lịch trả nợ của gói. Nghĩa vụ hiện tại đến từ bản chụp đã gộp và loại trùng giữa các nguồn. Thu nhập tháng là trung bình sáu tháng ròng đã xác minh trong cùng kỳ quan sát.

## Đặt ngưỡng theo gói vay

Trong bước **Kỳ vọng người vay & Quy tắc hợp đồng**, nhập phần trăm tại **DTI dự kiến tối đa (%)**. Wizard chấp nhận từ 0 đến 100% với tối đa hai chữ số thập phân. Bỏ trống nếu gói chỉ áp dụng bộ quy tắc hiện hành. Mỗi ngưỡng được lưu theo phiên bản chính sách dưới dạng số nguyên điểm cơ bản. Ví dụ 35,50% tương ứng `3550`. Phiên bản đã công bố giữ ngưỡng đã xác nhận. Để thay ngưỡng, tạo phiên bản gói mới.

Soroban giữ tổng thu nhập sáu tháng dưới dạng VND nguyên và so chéo để tránh làm tròn trước khi so ngưỡng.

```text
Đạt nếu 60.000 × (nghĩa vụ hiện tại + tiền trả kỳ đầu)
       ≤ tổng thu nhập xác minh sáu tháng × ngưỡng tính bằng điểm cơ bản
```

- **Bằng ngưỡng** trả `PASS`.
- **Vượt ngưỡng** trả `FAIL` với mã `PROJECTED_DTI` (12). Hai phép kiểm DTI và trần VND có thể trượt độc lập hoặc đồng thời.
- **Thiếu thu nhập hoặc tổng thu nhập bằng 0** trả `DATA_REQUIRED`. Nếu tra cứu bổ sung được dữ liệu hợp lệ, hệ thống đánh giá lại ở vòng 2. Nếu vẫn thiếu, hồ sơ chuyển thẩm định thủ công theo luồng hiện hành.
- **Hiển thị** làm tròn đến hai chữ số thập phân. Nếu số hiển thị trùng ngưỡng nhưng tỷ lệ gốc vượt ngưỡng, bảng thẩm định và PDF ghi rõ kết quả so sánh trước làm tròn.

## Hai vòng xét duyệt và lịch sử

Mỗi vòng sử dụng cùng ngưỡng đã ghim theo chính sách. Vòng 2 lấy thu nhập và nghĩa vụ nợ từ revision mới đã được xác minh qua tra cứu. Workflow Visualizer và báo cáo thể hiện công thức, giá trị thực tế, giới hạn và kết quả. Dữ kiện báo cáo được chuyển vào FinTrustAI để diễn giải theo kết quả đã chốt.

Gói đã ghim bộ quy tắc cũ tiếp tục đi qua deployment v1. Gói có DTI dùng ABI và fingerprint vòng xét duyệt v2. Giữ các WASM v1 theo hash deployment đang ghim khi nâng cấp môi trường có dữ liệu. Migration thêm khả năng khai báo ngưỡng và ghi sự kiện mới, giữ các hàng lịch sử. [Migration](../../supabase/migrations/202612140002_lending_projected_dti.sql) · [ABI DTI](../../blockchain/lending/src/projected_dti.rs)

## Kiểm thử bằng dữ liệu mô phỏng

| Ca thử | Ngưỡng gói | Vòng 1 | Vòng 2 |
| --- | ---: | --- | --- |
| Thu nhập xác minh tăng | 25% | 27,47% · FAIL | 19,62% · PASS |
| Thu nhập xác minh giảm | 30% | 27,47% · PASS | 34,33% · FAIL |
| Thu nhập chưa đủ tại vòng đầu | 25% | DATA_REQUIRED | 19,62% · PASS |

Các ca Soroban còn kiểm tỷ lệ đúng ngưỡng 40%, vượt ngưỡng do thêm 1 VND tiền trả, thu nhập bằng 0, trượt riêng trần VND và trượt đồng thời cả hai quy tắc. [Bộ test DTI](../../services/api/test/projected-dti.test.mjs) · [Kiểm thử Backend và hai vòng tra cứu](../../services/api/test/smoke-fts-lookup.mjs)

## Chạy WASM cục bộ

`scripts/run-web-ios.sh` build WASM có tính năng `projected-dti` ở thư mục riêng. Nếu khởi chạy Backend bằng cấu hình riêng, trỏ `FINTRUST_LENDING_DTI_WASM` tới đường dẫn tuyệt đối của bản build này. Tiếp tục dùng `FINTRUST_LENDING_WASM` và `FINTRUST_LENDING_LOOKUP_WASM` cho các deployment cũ.
