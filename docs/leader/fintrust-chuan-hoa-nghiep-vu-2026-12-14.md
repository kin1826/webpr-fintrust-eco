# FinTrust · Chuẩn hóa xét duyệt, tra cứu và Stellar Testnet

## Thứ tự triển khai

1. Khóa quyền xét ngoại lệ tại lớp cơ sở dữ liệu và đảm bảo ngân hàng vẫn phải quyết định thủ công.
2. Chuyển tra cứu tự động sang sau lượt xét đầu. Ghim chính sách và chỉ gửi lại lượt xét khi nhận được dữ liệu hợp lệ.
3. Dùng adapter Testnet để đồng bộ policy, revision và kết quả có giao dịch. Giữ các deployment cũ theo cấu hình đã ghim.
4. Kiểm tra các nguồn dữ liệu mẫu, API, báo cáo, Workflow Visualizer và ứng dụng.

## Chính sách xét ngoại lệ

| Nhóm | Xử lý |
| --- | --- |
| Hard Rule | Quyền người dùng, định danh, số tiền, kỳ hạn, phiên bản chính sách và snapshot được kiểm tại các điểm tiếp nhận và thực thi hiện hành. Quy tắc Contract nằm ngoài danh sách Soft Rule bị chặn khi xét ngoại lệ. |
| Soft Rule | `FTS_FLOOR`, `PROJECTED_DTI`, `PROJECTED_OBLIGATION`, `LATE_HISTORY` chỉ được duyệt ngoại lệ khi phiên bản chính sách có đặt giới hạn cho tất cả lỗi của receipt. |
| Thiếu dữ liệu và lỗi kỹ thuật | `DATA_REQUIRED` là trạng thái thiếu dữ liệu. Lỗi RPC vẫn đi theo nhánh chờ xử lý và thử lại. |

`rules.exceptionLimits` là cấu hình tùy chọn của API soạn gói. Giá trị là điểm FTS tối thiểu, trần DTI theo điểm cơ bản, trần nghĩa vụ theo VND hoặc số kỳ trễ tối đa tùy mã. Để trống nếu chưa có phê duyệt nghiệp vụ. Không có ngưỡng ngoại lệ mặc định. Quyết định lưu người xử lý, thời điểm và lý do trong `admin_decisions`, đồng thời lưu revision, policy và danh sách điều kiện thật sự vi phạm trong `lending_exception_decisions`. Kết quả Contract giữ FAIL. Ngân hàng phải quyết định, sau đó người vay xác nhận điều khoản trước khi giải ngân. Khi bật FinTrustProof, outbox có thể ghi riêng digest đã thêm salt của quyết định ngoại lệ.

## Tra cứu và dữ liệu

- Xét lần đầu trước khi hỏi quyền tra cứu. Luồng hiện hành tự kích hoạt khi Contract trả thiếu dữ liệu cho điều kiện của gói và có nhóm dữ liệu xác định được. Hồ sơ chỉ trượt FTS hoặc có tổ chức hỗ trợ lookup không tự tạo yêu cầu.
- Nguồn dữ liệu là tổ chức đang xét hồ sơ hoặc quản lý khoản vay đang hiệu lực. Ngân hàng liên kết vẫn xuất hiện như nguồn dữ liệu tài chính ban đầu. Quyền cấp mới gắn với từng yêu cầu. Lượt hai giữ cùng phiên bản chính sách và cần revision mới có dữ liệu hợp lệ.
- Tiếp tục dùng 10 kịch bản dữ liệu dưới migration FTS 4 thành phần với bản sao phiên bản riêng. Smoke dùng số liệu phù hợp cùng cửa sổ sáu tháng và kiểm FTS 84 lịch sử đọc được sau khi có FTS mới 92.
- Audit chỉ đọc trên Supabase demo ngày 14/12/2026 ghi nhận 10 kịch bản phiên bản 1, 2 ca thiếu thu nhập hoặc nghĩa vụ, 5 nguồn tra cứu hỗ trợ và 2 chính sách đã công bố. Có 1 chính sách có trần nghĩa vụ từ 300.000 đồng/tháng trở xuống và chưa có policy công bố đặt DTI. Cần xác nhận lại với chủ gói hoặc nhóm Kinh tế trước khi phát hành phiên bản thay thế. Cần đặc tả riêng tiêu chí tuổi tối đa hoặc yêu cầu xác minh chủ động nếu muốn tự kích hoạt tra cứu ngoài trường hợp thiếu dữ liệu.

## Bằng chứng Testnet

LendingRules thực thi tài chính trực tiếp. Adapter chỉ gửi hồ sơ có nguồn tổng hợp giả lập và khóa fixture thuộc danh sách đã cấu hình. Backend ghi envelope đã ký trước khi gửi, đối chiếu mã giao dịch, đọc lại quyết định và kiểm tra event `lookup_round_recorded` theo đúng địa chỉ contract. Chế độ Testnet dùng deployment riêng, không lấy kết quả local để xác nhận giao dịch.

**LendingRules** · `CD2P5PF6XWMNW7WXPASTABIPS7W7B7OWEZTW5AQ2V3ZRQRMIHXK7DZK5`

| Kịch bản | Kết quả | Ledger | Giao dịch |
| --- | --- | ---: | --- |
| Đạt | PASS | 6237340 | [2e59962c…](https://stellar.expert/explorer/testnet/tx/2e59962c4e8bc0fa6825865d5568f2d8f6f59b9551f45cad79bd196d7d7503c8) |
| Trượt DTI | FAIL · mã 12 | 6237342 | [78d1e7ea…](https://stellar.expert/explorer/testnet/tx/78d1e7ea5d12c643184498d66981d739edf905189ed0f1f6450d7abc485a0266) |
| Vòng 1 | DATA_REQUIRED | 6237343 | [4dec5c9b…](https://stellar.expert/explorer/testnet/tx/4dec5c9bc819f2458b9aa845e6653155ad626a4c363da5b97c2d8bb8248928ce) |
| Vòng 2 sau bổ sung | PASS | 6237345 | [68f54a1c…](https://stellar.expert/explorer/testnet/tx/68f54a1c074fd5417c67f72f8416ad3c1a9890a00e73a414cd16154af75ec6ce) |

Cả bốn giao dịch được đọc lại theo hash và đối chiếu event. Gọi lại từng yêu cầu trong smoke trả cùng giao dịch đã ghim.

**FinTrustScore** · `CBNKFWWO5TL5IJYDNNGGGX4M3EFDHYXYE2QBS7J3VEEDGXD65WSS5YZ5`. RPC Testnet mô phỏng hàm `calculate_score_v2` cho VN01, trả các điểm 85/85/100/100 và tổng **92**. [Giao dịch triển khai](https://stellar.expert/explorer/testnet/tx/3355b382be87dcc88e02816734f88056f19fdf05890383f7a00c4a374fd36f3b)

**FinTrustProof** · `CD5SJFWUBNNQBRH77O4GK2YZ3PMQTACFA7NVXUTOXVD5IB3WI5DIP45C`. Ghi và đọc lại digest mẫu trùng khớp trên ledger **6237376**. [Giao dịch ghi hash](https://stellar.expert/explorer/testnet/tx/125831f9450b561385872a8f4e88e4d6bd2a462bc2f2c9a29fb6249ac6744403)

## Triển khai môi trường demo

Áp dụng các migration còn thiếu theo thứ tự. Cấu hình `FINTRUST_LENDING_MODE=testnet`, `FINTRUST_LENDING_TESTNET_CONTRACT_ID` và `FINTRUST_LENDING_TESTNET_FIXTURES`. Script demo có thể đọc signer từ Stellar CLI. Dùng phiên bản gói mới để ghim lên Testnet. Hồ sơ và policy cũ tiếp tục được đọc theo deployment đã lưu. Soroban Local vẫn dùng trong kiểm thử và chế độ phát triển.

## Nội dung cần cập nhật trong Word

- Mục Stellar/Testnet và luồng nộp vay thêm bảng trách nhiệm của ba contract, giao dịch xét duyệt, lượt tra cứu thứ hai và giao dịch ghi bằng chứng.
- Mục 5.1.4 giữ FTS bốn thành phần, ghi rõ DTI dự kiến xét theo chính sách gói riêng với DTI của FTS.
- Mô tả Backend và PostgreSQL lưu hồ sơ người vay, điều khoản, dữ liệu gốc và quyết định ngoại lệ. Testnet nhận đầu vào tài chính giả lập hoặc digest đã thêm salt.
- Bổ sung Hard Rule, Soft Rule, trạng thái thiếu dữ liệu, quyền consent, xác nhận ngân hàng sau ngoại lệ và giới hạn của bộ demo.
