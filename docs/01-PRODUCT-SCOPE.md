# Sản phẩm và phạm vi

FinTrust giúp khách tìm và so sánh các gói vay, đồng thời giúp tổ chức cho vay quản lý sản phẩm và theo dõi hồ sơ. FinTrust đóng vai trò trung gian. Bản prototype phục vụ trình diễn dự án kết hợp Kinh tế và Blockchain, đồng thời giúp hai nhóm thống nhất nghiệp vụ và trải nghiệm. Nhóm Kinh tế chịu trách nhiệm điều kiện vay, phương pháp FHS, thị trường và mô hình doanh thu. Nhóm CNTT chuyển các quyết định đã duyệt vào thiết kế, dữ liệu và hệ thống.

## Phạm vi v0.1

| Vai trò | Luồng demo |
|---|---|
| Khách | Trang chủ → Marketplace → chi tiết hoặc so sánh → ước tính khoản trả → hướng dẫn mở ứng dụng giả lập |
| Lender Owner | Gửi hồ sơ tổ chức mẫu, xem trạng thái, tạo và công bố gói vay, mời nhân viên, đổi và thu hồi quyền |
| Lender Manager | Tạo, sửa, công bố, tạm dừng, đóng gói trong tổ chức. Xem hồ sơ và phân công Staff |
| Lender Staff | Xem hồ sơ được giao, đọc kết quả đánh giá giả lập và cập nhật tiến độ theo quyền |
| Platform Admin | Duyệt hoặc từ chối hồ sơ tổ chức, tạm khóa hoặc mở lại tổ chức, giám sát gói và sự kiện |
| Borrower | Dùng app iOS riêng để chọn phiên demo, tìm gói, xem FHS mẫu, gửi và theo dõi hồ sơ của mình |

Người dùng chọn hồ sơ nhân sự demo từ màn hình vào portal. Chủ tổ chức đang chờ xác minh vẫn có thể xem tiến độ và soạn bản nháp, sau đó mới được công bố khi Admin duyệt. Trong kịch bản trình diễn, chủ tổ chức có ngữ cảnh giới hạn từ lúc gửi hồ sơ và có quyền vận hành tương ứng sau khi tổ chức chuyển sang `ACTIVE`.

Luồng chính đi qua một nguồn dữ liệu. Khi Admin khóa tổ chức, gói của tổ chức biến mất khỏi Marketplace và URL chi tiết công khai hiển thị trạng thái không tìm thấy. Khi tổ chức được mở lại, các gói vẫn còn mở, đã công bố và còn hạn tự xuất hiện lại. Luồng hồ sơ dùng cả seed và hồ sơ giả lập gửi từ iOS. Hồ sơ gửi từ iOS xuất hiện trong Lender Portal của tổ chức sở hữu gói. Kết quả xét duyệt, điểm FHS, khoản vay và lịch sử trả nợ mẫu được đọc từ dữ liệu đã chuẩn bị. Các thao tác theo dõi tiến độ và phân công được mô phỏng riêng với quyết định cấp vốn.

## Thứ tự ưu tiên

- **P0** — Web ba không gian, iOS riêng, một API, đổi vai trò demo, tạo nháp và công bố gói, tìm và mở chi tiết ở Public, ước tính khoản trả, duyệt và khóa tổ chức, gửi hồ sơ mẫu từ iOS và nhận trên Lender Web, duy trì thay đổi sau reload và reset.
- **P1 trong demo** — So sánh, danh bạ tổ chức, hồ sơ vay có FHS và bằng chứng mẫu, quản trị nhân viên, giám sát gói và nhật ký. Khoản vay, kỳ trả và thông báo là khu vực đọc.
- **Sau demo** — MVP chính thức mở rộng iOS và API, bổ sung database, xác thực và phân quyền sản xuất, quy trình đồng ý chia sẻ dữ liệu, xét duyệt và lịch sử có kiểm toán theo nghiệp vụ đã duyệt. Financial Health Passport, AI phân tích dòng tiền và Stellar/Soroban thuộc hướng phát triển sau khi xác định dữ liệu và phương thức kiểm chứng.
- **Ngoài v0.1** — Borrower Portal trên Web, Android, KYC/CIC/ngân hàng/VietQR, tài khoản và email thật, giao dịch Stellar thật, giải ngân và thanh toán, subscription, mô hình chấm điểm hoặc AI thật. Khu vực công khai hướng dẫn mở bản iOS demo qua Xcode Simulator.

## Quyết định cần duyệt

1. **Hai ứng dụng và một API, theo yêu cầu đã chốt** — Web và iOS là hai client độc lập trong cùng repo. Chọn phiên nhân sự giả lập ở Web, chọn phiên người vay giả lập ở iOS. Số liệu, tổ chức, nhân sự, hồ sơ và bằng chứng đều được tạo cho demo.
2. **Gộp các trang nội dung** — Đặt giới thiệu, FAQ, quy trình và FHS trên Home. Đưa tổ chức và hồ sơ chi tiết vào danh bạ. Gộp trang cài đặt và xác minh tổ chức. Các bảng đọc cho khoản vay và thông báo có thể dùng chung một route.
3. **Công cụ ước tính** — Dùng trả góp đều theo dư nợ giảm dần, lãi suất cố định và đơn vị VND. Công thức chỉ phục vụ demo và dùng cho các gói mẫu có cùng phương thức.
4. **FHS và chứng cứ** — Điểm và kết quả đánh giá là seed trong thang 0–1000. Các tham chiếu `SIM-*` biểu thị chứng cứ giả lập. Trạng thái chứng cứ độc lập với trạng thái hồ sơ.

### Câu hỏi mở cho nhóm Kinh tế

| Chủ đề | Cần chốt trước MVP thật | Dùng trong v0.1 |
|---|---|---|
| FHS | Quy đổi DTI/SR/EF/CV, trọng số, nhóm điểm, chu kỳ mẫu, dữ liệu thiếu hoặc thu nhập bằng 0, nợ quá hạn và hiệu lực điểm | Điểm mẫu có ghi rõ là minh họa |
| Điều kiện vay | Quốc tịch, vay hiện hữu, gánh nợ sau khoản vay mới, biểu phí, kỳ hạn và phương pháp tính thực tế | Điều kiện mẫu, các kết quả đạt và chưa đạt có sẵn |
| Quyết định cấp vốn | Quyền quyết định cuối cùng, vai trò của Lender và smart contract, quy trình khiếu nại | Hồ sơ mẫu theo từng trạng thái |
| Dữ liệu đối tác | Căn cứ chia sẻ và phạm vi quyền, phía cung cấp dữ liệu và phía cho vay, dữ liệu off-chain và bằng chứng on-chain | Một kho dữ liệu tổng hợp do API quản lý |
| Kinh doanh | Phí giới thiệu, phí thành công hay phí nền tảng, cũng như phân khúc mục tiêu | Demo giá trị sản phẩm |
