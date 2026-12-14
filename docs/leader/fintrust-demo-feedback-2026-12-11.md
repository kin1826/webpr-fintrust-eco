# FinTrust · Feedback sau khi test demo ngày 11/12/2026

## Thanh toán theo từng kỳ tháng

**Trạng thái:** Chờ sửa sau lượt test hiện tại.

- Lấy ngày giải ngân làm mốc lập lịch trả. Ví dụ giải ngân ngày **11/12** thì kỳ đầu đến hạn **11/01**, kỳ tiếp theo **11/02**.
- Trước ngày đến hạn, khóa thanh toán kỳ đó. Chỉ mở kỳ đến hạn sớm nhất chưa trả. Các kỳ sau vẫn khóa, kể cả khi người vay vừa trả xong kỳ hiện tại.
- iOS hiển thị ngày mở thanh toán và trạng thái khóa từng kỳ. Backend áp cùng quy tắc cho thao tác thanh toán để gửi trực tiếp API cũng tuân theo lịch.
- Kiểm ca 11/12 → 11/01 → 11/02. Ngày 10/01 chưa trả được kỳ đầu. Ngày 11/01 trả được kỳ đầu. Sau khi trả kỳ đầu, kỳ hai vẫn khóa đến 11/02.
- Ca chậm trả nằm ngoài lượt demo hiện tại theo thứ tự ưu tiên của Bằng.
