# Cách tính FTS và xét duyệt khoản vay trong FinTrust

`FTS-DEMO-0.2` áp dụng mục 5.1.4 của báo cáo Word và bảng ngưỡng MVP đã chốt. Mô hình dùng sáu tháng lịch đã kết thúc theo giờ Việt Nam. Dữ liệu mô phỏng hiện có kỳ quan sát từ tháng 6 đến tháng 11/2026.

## Từ dữ liệu đến điểm

Gọi `M` là trung bình thu nhập ròng sáu tháng, `E` là chi tiêu tháng trung bình đã tách khoản trả nợ, `Eₑ` là phần chi thiết yếu trong `E`, `P` là tổng nghĩa vụ trả nợ tháng đã xác nhận và `B` là số dư dự phòng thanh khoản cuối kỳ. Hệ thống dùng cùng kỳ dữ liệu cho thu nhập và chi tiêu. Sáu tháng thu nhập được xếp từ cũ đến mới.

| Thành phần | Trọng số | Chỉ số gốc |
| --- | ---: | --- |
| Khả năng trả nợ `D` | 30% | `DTI = P ÷ M × 100`. Khoản vay trùng giữa ngân hàng và FinTrust được tính một lần. |
| Khả năng tích lũy `A` | 25% | `SR = (M − E − P) ÷ M × 100`. Khoản trả nợ xuất hiện một lần trong tổng chi. SR có thể âm. |
| Quỹ dự phòng `R` | 25% | `EF = B ÷ Eₑ`. Kết quả tính bằng số tháng chi thiết yếu. |
| Độ ổn định thu nhập `I` | 20% | `CV = σ ÷ M × 100`, với `σ = √(Σ(xᵢ − M)² ÷ 6)` là độ lệch chuẩn tổng thể. |

### Bảng quy đổi

| Điểm | DTI | SR | EF | CV |
| ---: | --- | --- | --- | --- |
| 100 | ≤ 15% | ≥ 25% | ≥ 6 tháng | ≤ 5% |
| 85 | > 15% đến 25% | ≥ 15% và < 25% | ≥ 3 và < 6 tháng | > 5% đến 15% |
| 65 | > 25% đến 35% | ≥ 5% và < 15% | ≥ 1 và < 3 tháng | > 15% đến 30% |
| 40 | > 35% đến 50% | ≥ 0% và < 5% | ≥ 0,5 và < 1 tháng | > 30% đến 50% |
| 0 | > 50% | < 0% | < 0,5 tháng | > 50% |

So sánh chỉ số gốc với ngưỡng trước khi làm tròn. Tính `FTS = 0,30D + 0,25A + 0,25R + 0,20I` rồi làm tròn đến số nguyên gần nhất, phần lẻ đúng 0,5 làm tròn lên. Thang hiện hành gồm **Tốt 85–100**, **Khá 70–84**, **Trung bình 50–69** và **Yếu 0–49**.

Thiếu một tháng thu nhập, thiếu dữ liệu đầu vào bắt buộc, thu nhập trung bình bằng 0 hoặc chi thiết yếu bằng 0 đều trả `INSUFFICIENT_DATA` và điểm rỗng. Tháng có thu nhập bằng 0 đã xác nhận vẫn được tính nếu trung bình cả kỳ dương. Nghĩa vụ bằng 0 cần dữ liệu xác nhận.

### Ví dụ từ dữ liệu mẫu

- **VN01** có thu nhập đều 15 triệu/tháng, chi tiêu 9 triệu/tháng gồm 6 triệu chi thiết yếu, trả nợ 3 triệu/tháng và quỹ dự phòng 36 triệu. DTI 20%, SR 20%, EF 6 tháng, CV 0%. Bốn điểm thành phần là **85 / 85 / 100 / 100**. Tổng 91,75 làm tròn thành **92**.
- **VN04** có thu nhập luân phiên 12 và 18 triệu, chi tiêu 7,5 triệu/tháng gồm 6 triệu chi thiết yếu, trả nợ 6 triệu/tháng và quỹ dự phòng 24 triệu. DTI 40%, SR 10%, EF 4 tháng, CV 20%. Bốn điểm thành phần là **40 / 65 / 85 / 65**. Tổng 62,5 làm tròn thành **63**.
- **VN05** thiếu lịch sử thu nhập và **VN09** thiếu nghĩa vụ nợ đã xác nhận. Cả hai dùng để thử trạng thái dữ liệu chưa đủ.

## Xét duyệt và tra cứu

1. Người vay cấp quyền `FINTRUST-BANK-DEMO-2` để đọc dữ liệu mô phỏng sáu tháng. Tài khoản đã liên kết theo quyền cũ có thể cấp quyền mới trên cùng tài khoản để tạo bản chụp mới.
2. Khi nộp hồ sơ, Backend khóa phiên bản gói, bản chụp tài chính và FTS lúc nộp. Soroban LendingRules đánh giá bốn điểm thành phần và điểm sàn của gói. Dòng tiền vẫn là điều kiện riêng nếu gói bật ngưỡng. Khoản trả dự kiến của gói mới được cộng khi kiểm tra trần nghĩa vụ trong hợp đồng.
3. Yêu cầu tra cứu tự động được tạo ngay khi nộp. Nguồn tra cứu phải đáp ứng điều kiện nghiệp vụ và quyền chia sẻ. Admin có thể tra cứu thủ công theo phạm vi được cấp, với dữ liệu được giới hạn theo nhóm đã duyệt.
4. Dữ liệu tra cứu có thể điều chỉnh thu nhập cùng kỳ, chi tiêu, quỹ dự phòng hoặc nghĩa vụ nợ. Backend tính lại đủ bốn thành phần từ dữ liệu gốc rồi tạo bản chụp mới cho vòng 2, dù điểm tăng, giảm hay giữ nguyên. Cả hai vòng có thể đối chiếu trong Workflow Visualizer. Tra cứu thủ công cung cấp dữ liệu xem xét theo quyền yêu cầu.
5. Báo cáo lấy điểm và kết quả từ lượt đánh giá cuối đã được xác nhận. Workflow và Web hiển thị điểm lúc nộp riêng với điểm xét duyệt. FinTrustAI nhận các điểm thành phần đã chấm cùng phiên bản mô hình và chỉ số gốc để diễn giải.

Phiên bản `FTS-DEMO-5-V1` vẫn dùng cho hồ sơ đã ghim theo mô hình cũ. Migration thêm trường đầu vào, chỉ số gốc và điểm thành phần cho phiên bản mới. Các snapshot, quyết định, bytes XDR và điểm lịch sử được giữ theo phiên bản đã lưu. [Migration cơ sở dữ liệu](../../supabase/migrations/202612140001_fts_four_factor.sql)

## Mã triển khai và bộ kiểm thử

- [FTS Engine](../../services/api/src/score-engine-fts.mjs) và [scorer Soroban](../../blockchain/scoring/src/lib.rs) tính theo cùng bảng ngưỡng. Scorer WASM mới có hàm `calculate_score_v2` và tiếp tục nhận yêu cầu phiên bản cũ qua `calculate_score`.
- [Ghép dữ liệu tra cứu](../../services/api/src/lending-lookup-financial.mjs) và [worker xét duyệt](../../services/api/src/lending-review-worker.mjs) lưu dấu vết của từng vòng. LendingRules tiếp tục dùng ABI hiện có.
- [Bộ kiểm FTS](../../services/api/test/fts-four-factor.test.mjs) kiểm các điểm ngay tại và sát ngưỡng, thu nhập bằng 0, dữ liệu thiếu, sự tương đương Backend/Soroban và tính tương thích với v1.
- [Kiểm thử PostgreSQL và Soroban](../../services/api/test/smoke-fts-lookup.mjs) kiểm hai hồ sơ có điểm ban đầu 81. Hồ sơ nhận thu nhập cùng kỳ tốt hơn đạt **96** và **PASS**. Hồ sơ nhận số dư dự phòng bằng 0 còn **56** và **FAIL**. Kiểm thử đối chiếu bản chụp lúc nộp, hai lượt đánh giá, báo cáo PDF và tra cứu thủ công có phạm vi.
