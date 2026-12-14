# Mẫu PDF cho demo vay FinTrust

Thư mục này chứa hai tệp PDF mẫu bên dưới. Dùng bản trắng hoặc bản đã điền dữ liệu giả. Nếu lấy mẫu từ bên ngoài, ghi nguồn tham khảo vào README này.

| Tên tệp | Nội dung và cách dùng |
|---|---|
| `FinTrust_Giay_De_Nghi_Vay_Von_Fillable.pdf` | Hồ sơ đề nghị vay. Backend điền mã hồ sơ, ngày gửi, thông tin người vay theo quyền, mục đích, số tiền và kỳ hạn đề nghị, cùng điều khoản gói lúc gửi. |
| `assessment-report-template.pdf` | Báo cáo thẩm định FinTrust. Backend dùng cùng một bố cục để xuất bản Admin và bản ngân hàng theo quyền. Các trường gồm mã hồ sơ, phiên bản gói và luật, FTS và ngưỡng, kết quả xét, mã lý do, diễn giải và bước xử lý tiếp theo. |

Ưu tiên mẫu A4 gọn, có thể sửa được hoặc có trường điền. Với PDF mẫu chỉ có bố cục, Backend có thể dùng làm tham chiếu để dựng lại bằng bộ xuất PDF hiện có. Báo cáo sinh ra từ hồ sơ được lưu theo cơ chế phiên bản của Backend.

Chỉ sử dụng dữ liệu giả trong các mẫu đưa vào Git. Giữ CCCD, sao kê, chữ ký và thông tin tài chính thật ngoài thư mục này.

## Điền báo cáo thẩm định

Mẫu thẩm định là PDF A4 một trang với 22 trường AcroForm. Bản Admin và bản ngân hàng dùng cùng mẫu. Quyền truy cập và mức chi tiết mỗi bản do Backend xác định trước khi điền.

- Hồ sơ và gói vay: `application_id`, `report_audience`, `lender_name`, `package_name`, `amount_vnd`, `term_months`, `package_version`.
- Kết quả đánh giá: `fts_total`, `fts_floor`, `rules_version`, `assessment_source`, `assessment_result`, `assessed_at`, `reason_codes`, `component_details`, `explanation`.
- Quyết định và phát hành: `fintrust_decision`, `decision_at`, `decision_reason`, `next_step`, `report_version`, `issued_at`.

Dùng dữ kiện tại thời điểm xét và kiểm tra độ dài trước khi phát hành. Với các giá trị tiếng Việt, Backend cần nhúng font Unicode khi cập nhật phần hiển thị của các trường. Nếu bật Ollama, chỉ dùng kết quả của mô hình cho trường `explanation`.
