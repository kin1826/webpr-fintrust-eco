# Soroban FHS-DEMO-5-V1

Scorer mô phỏng dùng contract và WASM riêng. Backend kiểm nguồn dữ liệu tổng hợp và chuẩn hóa năm trường trước khi gọi. Hàm không đọc hoặc ghi storage, phát event hay yêu cầu authorization.

| Vị trí | Tham số Soroban | Trường Backend |
|---|---|---|
| 1 | `monthly_essential_expense_vnd: Option<u64>` | `monthlyEssentialExpenseVnd` |
| 2 | `has_debt: Option<bool>` | `hasDebt` |
| 3 | `outstanding_debt_vnd: Option<u64>` | `outstandingDebtVnd` |
| 4 | `remaining_debt_months: Option<u32>` | `remainingDebtMonths` |
| 5 | `monthly_income_vnd: Option<u64>` | `monthlyIncomeVnd` |

Gọi `calculate_score` với đủ năm vị trí. `Option::None` là `SCV_VOID`. Giá trị có mặt dùng trực tiếp `SCV_U64`, `SCV_BOOL` hoặc `SCV_U32`. Trả `Result<Option<u32>, ScoreError>`. Trên wire, `SCV_U32` (kể cả 0) là điểm hợp lệ, `SCV_VOID` biểu thị `INSUFFICIENT_DATA`, và `Error(Contract, 1)` là `INVALID_DEBT`. Lỗi gọi host, timeout và lỗi RPC cần xử lý như lỗi engine.

- Giá trị chưa biết dùng `null`. Có bất kỳ trường `null` hoặc thu nhập bằng 0 thì trả `INSUFFICIENT_DATA` trước khi kiểm quan hệ nợ. Backend chỉ chuyển giá trị thiếu thành `null` sau khi chuẩn hóa. Số âm, số lẻ, sai kiểu và ngoài miền kiểu dữ liệu cần bị từ chối ở biên chuẩn hóa.
- `hasDebt=false` đòi dư nợ và số tháng cùng bằng 0. `hasDebt=true` đòi cả hai dương. Vi phạm trả `INVALID_DEBT`.
- Dùng phép tính số nguyên mở rộng để tránh tràn giá trị `u64 × 200`. Đặt `payment = ceil(debt / months)` khi có nợ và 0 khi không nợ. Đặt `surplus = income − expense − payment`. Lấy `cashScore = clamp(floor(surplus × 200 / income), 0, 100)` và `debtScore = clamp(100 − floor(payment × 200 / income), 0, 100)`. Điểm là `floor((7 × cashScore + 3 × debtScore + 5) / 10)`.

[Vector JSON dùng chung](../scoring/vectors.json) biểu diễn VND bằng chuỗi thập phân để giữ đủ miền `u64` trong JavaScript. Dùng `BigInt` để tạo `ScVal` u64. Số tháng là JSON number trong miền `u32`. Kết quả vector có `status` và `score`. Status điểm hợp lệ là `READY`.

Mode bàn giao là **local Soroban WASM**, nhãn `engineSource: "soroban-local"`. Backend gọi tiến trình trực tiếp với timeout đề xuất 5 giây mỗi lượt chạy sau khi build, truyền JSON một dòng qua stdin gồm năm trường trong vector và đọc một kết quả JSON từ stdout. Kết quả gồm `modelVersion`, `engineSource`, `status` và `score`. Lỗi tiến trình hoặc timeout cần xử lý riêng. Nếu Backend dùng engine số nguyên dự phòng, nguồn tương ứng là `backend-local` và dùng cùng vector. Nếu sau này dùng mô phỏng RPC Testnet, nguồn là `soroban-testnet-simulation`. Simulation không cung cấp transaction đã xác nhận.
