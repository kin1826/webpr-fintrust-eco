IOS
Làm trong fintrust-worktree-gemini-ios, nhánh feat/remake-assessment-ios từ 988c492. Đọc AGENTS.md, STATUS_MAPPING, API_CONTRACT và ACCEPTANCE_TEST tại docs/loan-assessment-remake của fintrust-pr. Bắt đầu lượt 2 khi có hợp đồng Borrower đã chốt. Chỉ sửa apps/ios.

1. Đồng bộ label danh sách và tiến độ chi tiết. Hiện đang thẩm định, chờ FinTrust, chờ ngân hàng, điều khoản, giải ngân, từ chối và lỗi theo DTO dành cho người vay. Giữ lý do được phép xem.
2. Dùng refresh/polling hiện có để nhận thay đổi sau nộp và sau giải ngân. Kiểm foreground, mất mạng, hồ sơ cũ và cùng mã với Admin.
3. Chỉ hiện bằng chứng liên quan được cấp quyền. Phân biệt local và Testnet. Giữ form nhiều bước, PDF đề nghị vay, so sánh AI và phạm vi privacy hiện có. Không đưa điểm thành phần hoặc báo cáo Admin vào app.
4. Kiểm fixture decode, unit và build. Leader sẽ chạy trên Simulator một lượt với Web/Backend sau gộp. Bàn giao SHA, lệnh test đã chạy và giới hạn. Không merge.
