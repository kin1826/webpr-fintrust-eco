# Đặc tả giao diện

Dùng shell Admin và hệ thiết kế hiện có. Màu như mẫu ở vùng nội dung, nền sáng, emerald cho trạng thái đạt, navy cho tiêu đề, tối ưu thông tin trên desktop. Giữ sidebar, header và các trang ngoài phạm vi. Thiết kế responsive, thao tác bàn phím, trạng thái có chữ đi cùng màu. Hiệu ứng ngắn và hỗ trợ reduced motion.

## Danh sách Admin

Tiêu đề Hồ sơ & Thẩm định, nút Xuất Excel khi Backend cung cấp cùng phạm vi lọc. Bên dưới là thống kê toàn bộ, chờ FinTrust, chờ giải ngân và đã giải ngân, theo tập dữ liệu truy vấn thay vì trang đang mở. Thanh công cụ có tìm mã/tên, lọc tổ chức, trạng thái, khoảng ngày, AUTO/MANUAL, sắp xếp. Mới nộp lên đầu mặc định. Phân trang phía API, giữ bộ lọc khi quay lại.

Mỗi hồ sơ là một hàng card ngang theo mẫu. Dòng đầu đặt sau mã hồ sơ là ngày nộp/cập nhật, badge nghiệp vụ ở góc phải. Dòng giữa người vay ↔ ngân hàng với logo/avatar hoặc icon. Dòng tiếp theo có tên gói, số tiền đề nghị nổi bật, kỳ hạn và FTS snapshot. Dải cuối có trạng thái Smart Contract, phiên bản policy, hash rút gọn nếu đã có, và nút Chi tiết. Không hiển thị CCCD, dữ liệu ngân hàng riêng tư hoặc hash đầy đủ ở danh sách. Khi hồ sơ mới có, lên danh sách gần như ngay lập tức dù chưa có điểm hoặc PDF. Giữ card đang đọc và vị trí cuộn khi cập nhật. Có skeleton ở tải đầu, rỗng, lỗi và Thử lại.

## Chi tiết hồ sơ

Dùng trang đầy đủ có URL. Header giữ mã hồ sơ, thời điểm, trạng thái, người vay ↔ ngân hàng, gói/policy, số tiền đề nghị và thực giải ngân, kỳ hạn, lãi suất, hoa hồng đã phát sinh. Dùng “Chưa phát sinh” khi chưa có giá trị. Thanh tiến trình 6 mốc: Tiếp nhận, Thẩm định, FinTrust, Ngân hàng, Giải ngân, Theo dõi. Hiện mốc đang xử lý, mốc đã xong, dừng hoặc chưa chạy. Mốc chỉ có thời điểm khi Backend có bằng chứng.

1. **Tổng quan:** ba nhóm Người vay, Khoản vay, Kết quả và bước tiếp theo. Dữ liệu định danh theo quyền, CCCD che theo mặc định. Thể hiện ai đang giữ hồ sơ và hành động tiếp. Thẻ FinTrustAI có trạng thái riêng và lối xem PDF.
2. **Thẩm định:** FTS và sàn, điểm thành phần, nghĩa vụ hiện tại/dự kiến, lịch sử quá hạn, policy và snapshot. Bảng render theo API, cột mã/tên, mô tả, thực tế, yêu cầu, thực thi bởi, kết quả và lý do. Khi chưa có quyết định, giữ bảng với trạng thái đang kiểm tra hoặc chưa có kết quả. Khi contract xong, cập nhật ngay. FinTrustAI có thể còn đang tạo, đã xong, dùng mẫu dự phòng hoặc lỗi. Dashboard vẫn đọc được bảng khi báo cáo đang chờ.
3. **Blockchain:** hai cột danh sách bằng chứng và Inspector. Hiện network, contract, method, hash, ledger, thời điểm, policy/snapshot, event và kết quả nghiệp vụ khi có. Cho copy mã và mở Explorer khi bằng chứng Testnet hợp lệ. Ẩn trường thiếu và đánh dấu bằng chứng chưa có. Kết quả giao dịch và kết quả xét duyệt là hai trạng thái.
4. **Tài liệu:** danh mục theo loại và viewer PDF lớn. Hiện bên tạo/nhận, thời gian, phiên bản, kích thước khi có, xem và tải. Hai PDF hiện có là mặc định. Quyết định, điều khoản, biên nhận và tài liệu khác chỉ mở/tải khi API có tài nguyên thật. Báo cáo còn đang chuẩn bị dùng placeholder riêng. Giữ xác nhận đã xem đúng version và RBAC.
5. **Lịch sử xử lý & bàn giao:** timeline có giờ, người thực hiện, bên gửi → bên nhận, nội dung, kết quả, lý do và liên kết tài liệu/bằng chứng. Có thể mở rộng chi tiết. Ví dụ “FinTrust → Ngân hàng Hải Đăng, đã chuyển giấy đề nghị và báo cáo phiên bản 1”. Chỉ ghi “đã tiếp nhận” khi có dữ liệu phía nhận. AUTO ghi “Ngân hàng đã ủy quyền giải ngân tự động” khi gói có ủy quyền.
6. **Khoản vay:** sau khi giải ngân hiện số tiền, dư gốc, đã trả, kỳ tới, hạn trả, số ngày quá hạn, AutoPay, hoa hồng và lịch từng kỳ. Dùng trạng thái thật cho kỳ chưa đến hạn, chờ/đang trả, đã trả, quá hạn hoặc trả bù. Biên nhận/proof chỉ xuất hiện theo đường dẫn thật.

Ngoại lệ Admin: hiện quy tắc trượt và nút duyệt/từ chối đúng quyền và trạng thái. Nhập lý do, xác nhận và gọi API đang dùng. Giữ nguyên yêu cầu báo cáo đúng phiên bản. Tắt thao tác khi đang gửi, reload dữ kiện khi version cũ hoặc hồ sơ đã đổi.

Lender dùng lại header, timeline, bảng thẩm định, viewer và Inspector với DTO theo tenant/role. Hồ sơ trước handoff dùng trạng thái đã quy định. iOS chỉ đồng bộ trạng thái, tiến độ, lý do đã lọc và proof xác minh được.
