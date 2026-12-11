# Trạng thái dùng chung

| Nguồn Backend | Danh sách Admin | Chi tiết |
|---|---|---|
| ANALYZING, EVALUATING, chờ kết quả REPORT_PENDING hoặc RPC_RETRY khi chưa có bước nghiệp vụ kế tiếp | Đang thẩm định | Tách tình trạng đánh giá Smart Contract và tình trạng tạo báo cáo |
| WAITING_FINTRUST_ADMIN | Chờ FinTrust duyệt | Lý do, rule trượt, tài liệu và hành động được phép |
| PENDING_BANK_CONFIRMATION | Chờ ngân hàng duyệt | Chờ xác nhận thủ công và ai có quyền |
| AWAITING_TERMS_ACCEPTANCE, PAYOUT_PENDING hoặc PAYOUT_UNKNOWN | Đã duyệt – Chờ giải ngân | Chờ người vay, đang giải ngân hoặc đang đối soát |
| DISBURSED | Đã giải ngân | Biên nhận và ngày xác nhận |
| FINTRUST_DECLINED, BANK_DECLINED | Đã từ chối | Bên từ chối và lý do |
| CANCELLED, TERMS_EXPIRED | Đã hủy / Hết hạn | Nguồn trạng thái và thời điểm |
| PAYOUT_FAILED | Cần xử lý | Lỗi đã xác nhận, hành động đối soát nếu có |
| SETTLED | Đã tất toán | Tóm tắt khoản vay và dữ liệu tất toán |

Enum chi tiết giữ nguyên. Mã chưa biết hiển thị “Đang cập nhật”. Rule có PASS, FAIL, SKIPPED, NOT_RUN, PENDING, UNKNOWN, ERROR. Chỉ chứng cứ đánh giá hợp lệ mới sinh PASS/FAIL. PDF và AI mỗi loại có PENDING, READY, FAILED, UNAVAILABLE; AI có thêm FALLBACK kèm nguồn. Màn Borrower dịch theo ngữ cảnh và chỉ hiển thị lý do được cấp quyền.
