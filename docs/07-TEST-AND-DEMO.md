# Kiểm thử và kịch bản trình diễn

Các lệnh này là hợp đồng sau khi triển khai. Trong mốc nền, Codex và Gemini Web phối hợp thiết lập `npm run dev:api`, `npm run dev:web`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`. Trong mốc nghiệm thu, bổ sung `npm run test:e2e` cho Web và xác minh app iOS qua Xcode Simulator. Chạy `npm ci` khi đã có lockfile. Báo cáo ghi lệnh, commit, dữ liệu đầu vào và kết quả. Test chưa chạy phải được ghi rõ.

| ID | Cách thử | Kết quả mong đợi |
|---|---|---|
| T01 | Guest vào Home, Marketplace, lọc tên Việt không dấu, số tiền, kỳ hạn, giới hạn lãi suất, sắp xếp, xóa filter | Danh sách lấy cùng nguồn dữ liệu, lọc đúng biên, ẩn gói paused/expired/closed và của org suspended |
| T02 | Guest mở route portal trực tiếp và xem trang hướng dẫn từ chi tiết gói | Route nội bộ yêu cầu phiên demo, hướng dẫn app giữ ngữ cảnh gói và UI công khai chỉ cho xem, so sánh, ước tính |
| T03 | Chọn Owner rồi Manager seed | Vào đúng dashboard; tạo nháp rồi cập nhật bằng Manager có quyền |
| T04 | Public trước và sau khi Owner công bố một gói đặt tên riêng | Trước công bố không tìm thấy. Sau công bố tìm được đúng giá trị, tổ chức và URL |
| T05 | Pause, resume, close. Test riêng `now === expiresAt` | Pause/close/expired ẩn trên list và detail. Resume hợp lệ xuất hiện lại |
| T06 | Owner Vườn Sáng gửi hồ sơ, thử công bố khi pending. Admin duyệt, thử lại | Công bố bị từ chối khi pending, thành công sau duyệt. Audit có actor và hành động |
| T07 | Admin từ chối một hồ sơ pending. Tạm khóa rồi khôi phục org có gói đang mở | Tổ chức thấy bị từ chối. Gói active ẩn lúc khóa, xuất hiện lại theo rule khi khôi phục |
| T08 | Lưu gói và phiên, reload URL trực tiếp. Mô phỏng lỗi ghi snapshot API và snapshot hỏng | Tải lại client và khởi động lại API vẫn đọc dữ liệu hợp lệ. Lỗi ghi không áp dụng một phần. Snapshot hỏng phục hồi seed và báo trạng thái |
| T09 | Estimator với P=12.000.000, n=12, r=0; tiếp đó P=10.000.000, n=12, annualRateBps=1.200 | Lần lượt ra 1.000.000/tháng và khoảng 888.488/tháng, tổng lãi mẫu lần hai 661.855 VND. Giá trị ngoài điều kiện trả lỗi |
| T10 | Tạo một thay đổi, chọn Admin và bấm xác nhận Reset Demo Data, reload | Seed được phục hồi, token của cả hai client hết hiệu lực, Web xóa compare tray và về `/demo` |
| T11 | Owner mời Staff, chấp nhận, chuyển phiên, đổi thành Manager, thu hồi | Hiệu lực theo vai trò mới. Sau thu hồi, request bị từ chối và tài khoản không dùng được |
| T12 | Staff truy cập deep link package và gọi mutation; Staff truy cập hồ sơ chưa được giao | Phân quyền service chặn. Giao diện phản ánh quyền của Staff |
| T13 | Từ tổ chức A mở ID hồ sơ/gói nội bộ của B. Admin gọi service hồ sơ lender | A nhận `NOT_FOUND` đối với tài nguyên ngoài phạm vi. Admin nhận `FORBIDDEN` |
| T14 | Xem FHS đạt, không đạt, thiếu. Sau khi sửa gói xem lại hồ sơ cũ. Xem chứng cứ failed cạnh hồ sơ đã duyệt | Giữ snapshot cũ. FHS hiển thị đúng kết quả giả lập. Trạng thái chứng cứ và hồ sơ độc lập |
| T15 | Lọc về rỗng, cắt một lần query hoặc giả lập kết quả lỗi, xem trạng thái tải và retry | Empty có cách trở lại, loading có trạng thái rõ, lỗi có hướng thử lại và form giữ dữ liệu |
| T16 | Thêm 2, 3, rồi thử 4 gói để so sánh, pause một gói đã chọn, mở một trang tổ chức | Giới hạn 3, loại mục không còn công khai, tránh so sánh dưới 2 mục, danh bạ dùng dữ liệu cùng nguồn |
| T17 | Mở mọi route P0 ở 390/768/1440, kiểm thử P1 tiêu biểu bằng chuột và bàn phím, tải lại route sâu | Điều hướng, focus, lỗi và nội dung hoạt động. Không tràn ngang toàn trang. Bảng cuộn trong vùng của bảng nếu cần |
| T18 | Kiểm tra fixture, copy và ảnh giao diện, đọc monitoring/nhật ký | Tên và số liệu mang nhãn giả lập, chứng cứ mã SIM, dùng nút hướng dẫn app nội bộ. Không lộ dữ liệu tài chính trong Public/Admin audit |

| T19 | Mở project Xcode, chọn Simulator và chạy khi API bật. Tắt API, tải lại màn hình, bật API và thử lại | iOS gọi được API trên Mac, có loading/error/retry. Web vẫn là client độc lập |
| T20 | Công bố gói từ Web, mở gói trên iOS, gửi hồ sơ và lấy mã. Gửi lại cùng requestId. Tìm mã trên Lender Web | Hai client thấy cùng một gói và hồ sơ. Gửi lại cùng nội dung giữ một hồ sơ. Tổ chức khác không thấy |
| T21 | Chọn hai Borrower, thử lấy mã hồ sơ của người còn lại và gọi endpoint Lender. Khóa gói rồi thử gửi hồ sơ từ màn hình cũ. Admin reset trong khi iOS vẫn mở | API chặn khác chủ/quyền, từ chối gói không còn mở và xóa hiệu lực phiên ở cả hai client |

Unit ưu tiên T01, T05, T08–T09, T11–T14. Playwright ưu tiên T02, T04, T06–T08 và T10–T13 theo hành trình kết hợp. Các trạng thái UX, responsive và ngôn ngữ cần kiểm thủ công trên build đã tích hợp. Khi trình diễn, dùng seed reset gần nhất và một tab Web để đổi vai trò và một Simulator để chạy iOS.

## Kịch bản A — Từ tổ chức mới đến Marketplace

1. Vào `/demo`, chọn Platform Admin để reset rồi chọn Owner Vườn Sáng Demo. Gửi hồ sơ xác minh mẫu và tạo gói nháp tên “Vườn Sáng Linh Hoạt”. Thử công bố khi đang chờ duyệt để thấy quyền bị chặn.
2. Chuyển Platform Admin, mở hàng đợi, phê duyệt Vườn Sáng. Chuyển lại Owner, công bố gói.
3. Về Public, tìm tên gói, mở chi tiết, nhập ví dụ 12 triệu VND trong 12 tháng nếu thuộc hạn mức vừa tạo. Mở hướng dẫn app.
4. Mở app iOS trong Simulator, chọn Borrower, tìm gói vừa công bố, gửi hồ sơ mẫu và ghi mã. Trở lại Lender Web, làm mới danh sách hồ sơ và tìm cùng mã. Reload trang chi tiết để xác minh dữ liệu lưu. Nếu cần nhấn mạnh tác động quản trị, khóa Vườn Sáng rồi thử tìm và mở URL gói. Khôi phục tổ chức và xác minh gói xuất hiện lại.

## Kịch bản B — Phân quyền nhân viên

1. Chọn Owner Hải Đăng, mời `staff-moi@example.invalid` làm Staff và xác nhận chấp nhận mô phỏng.
2. Phân công một hồ sơ cho tài khoản mới. Chuyển phiên sang Staff, mở hồ sơ được giao và gửi trạng thái “Cần quản lý xem”.
3. Thử mở URL quản lý gói và một hồ sơ chưa được giao. Về Owner, thu hồi quyền rồi thử chọn lại tài khoản.

## Kịch bản C — FHS và chứng cứ mô phỏng

1. Chọn Manager Hải Đăng, lọc hồ sơ và mở một trường hợp có FHS và điều kiện đạt/chưa đạt. Đối chiếu điều khoản tại thời điểm nộp.
2. Mở một hồ sơ có chứng cứ `SIM-*`, đọc trạng thái hồ sơ và trạng thái chứng cứ độc lập. Mở hồ sơ thiếu đánh giá để thấy UI fallback.
3. Chuyển Admin, kiểm tra log và giám sát chứng cứ. Admin dùng metadata giám sát, phần FHS tiếp tục nằm trong Lender view được phép.

Với iOS, chạy luồng chính trên iOS 26+ và iOS 17/18 để đối chiếu Liquid Glass và fallback theo bản giao việc. Ghi chính xác runtime đã kiểm. Kết thúc bằng cách reset sau buổi thử. Khi trình diễn chính thức có thể giữ nguyên bước cuối đã thống nhất với người trình bày.
