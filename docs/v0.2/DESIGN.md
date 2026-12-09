# Ý tưởng thực hiện và bằng chứng đi thi

## Một hồ sơ xuyên ba tài khoản

| Vai trò | Màn hình và hành động chính | Dữ liệu được thấy |
|---|---|---|
| Guest | Trang chủ, tìm kiếm/lọc và chi tiết gói, điểm vào đăng nhập | Gói đã publish và điều khoản công khai |
| Borrower, iOS | Đăng ký/đăng nhập, xác thực CCCD mẫu, consent, chọn ngân hàng chính và tài khoản nhận, Home, tìm gói, gửi hồ sơ, chi tiết/trạng thái, xác nhận điều khoản | Một điểm tổng, thời điểm tính, lịch sử của mình và tổng tiền giải ngân mô phỏng |
| Lender Owner/Manager/Staff, Web | Đăng ký tổ chức, trạng thái xác minh, thành viên và gói, danh sách hồ sơ được phân, báo cáo AI, xác nhận/từ chối giải ngân, inbox | Theo tổ chức và quyền cụ thể. Phân biệt quản lý nhân sự, công bố gói, đọc báo cáo và xác nhận giải ngân trong ma trận phase 01 |
| FinTrust Admin, Web | Duyệt tổ chức, hàng đợi có nút “Mở hồ sơ”, chi tiết, quyết định có lý do, thông báo và audit | Chi tiết phân tích của hồ sơ được phép; mọi quyết định gắn với danh tính đã đăng nhập |

Đặt ô tài khoản mẫu ở màn đăng nhập Web/iOS theo đúng loại client. Chọn ô điền định danh và cho nhập mật khẩu. Đăng xuất xoá token/cache cá nhân, quay về đăng nhập; kiểm tra nút Back, deep link, tab cũ và tài khoản kế tiếp. Vô hiệu hóa khả năng tạo phiên theo vai trò và reset demo từ giao diện/API của môi trường v0.2. Web giữ đường dẫn từ thông báo đến chi tiết; cả hàng đợi và “Mở hồ sơ” dẫn tới cùng một màn có action rõ ràng.

Vận dụng skill UI/UX khi làm từng màn. Form có label, autocomplete, thông báo lỗi sát ô, giữ dữ liệu hợp lệ khi thử lại. Danh sách phân biệt đang tải, chưa có hồ sơ và mất kết nối. Trạng thái dùng chữ kèm màu, nút có focus bàn phím. Trên iOS dùng Dynamic Type, VoiceOver, Reduce Motion, vùng chạm tối thiểu 44 pt. Dùng Liquid Glass qua API có kiểm tra availability trên iOS 26+, dùng material/nền đủ tương phản trên 17–18; kiểm từng runtime và ghi rõ bản chưa chạy.

## Tính FHS và hiển thị số tiền

Backend lưu consent có phạm vi và hạn dùng. CCCD là kịch bản chọn sẵn, tài khoản nhận là tài khoản mẫu thuộc người vay. Nội dung gợi ý “Hãy liên kết tài khoản chính để FinTrust có đủ dữ liệu thu nhập khi tính điểm.” Dùng dữ liệu thực sự có trong fixture để tính, không thưởng điểm mặc định vì chọn ngân hàng chính.

Sau khi mock provider đồng bộ thành công, tạo snapshot, chạy model có version, lưu assessment rồi trả điểm cho iOS. Công thức 0–100 là 0,30 × D + 0,25 × A + 0,25 × R + 0,20 × I. D/A/R/I là **điểm đã quy đổi** từ DTI, tỷ lệ tiết kiệm, số tháng dự phòng, độ ổn định thu nhập. Ví dụ test bộ tổng hợp với bốn điểm đã chuẩn hóa bằng 80 phải ra 80. Đây chỉ kiểm phép tổng hợp. Bảng quy đổi, cách làm tròn, cửa sổ dữ liệu, xử lý thu nhập bằng 0 và hiệu lực model phải có version được duyệt. Thiếu dữ liệu → hiển thị “Chưa đủ dữ liệu để tính điểm”. Điểm chi tiết chỉ có trong DTO phân quyền của người đánh giá.

AI mô phỏng tạo báo cáo có phiên bản từ snapshot đã dùng, cùng thời điểm gửi bản tham chiếu tới FinTrust và ngân hàng đúng hồ sơ. Người vay chỉ nhận trạng thái phù hợp. Ngân hàng xác nhận/từ chối sau quyết định Admin. Khi duyệt và người vay chấp nhận điều khoản, tiến trình mock payout ghi SUCCESS rồi mới cập nhật khoản vay. Home iOS hiển thị “Đã giải ngân mô phỏng” = tổng VND các giao dịch SUCCESS của chính người vay, ban đầu 0; chi tiết có số tiền từng khoản, tài khoản che số, thời gian và mã biên nhận demo. Không cộng khi mới duyệt, đang chờ, thất bại hoặc retry cùng giao dịch.

## Thiết kế Data

| Dữ liệu | Nơi quyết định và lưu | Chứng cứ đối chiếu |
|---|---|---|
| Auth, role, tổ chức, consent, danh tính, ngân hàng, lịch sử tài chính | Auth cấp danh tính; PostgreSQL riêng lưu nghiệp vụ. API kiểm quyền theo subject, membership và assignment | Thử hai tenant và hai borrower; access log không lưu token hoặc dữ liệu gốc |
| FHS, model, đầu vào, AI report, quyết định, hợp đồng và xác nhận ngân hàng | Off-chain, có version, timestamp và actor. Chỉ mock provider xác nhận chuyển tiền ở demo | Cùng mã hồ sơ nối iOS, Web và biên nhận; từ chối vẫn có audit |
| Phiên bản chính sách, hạn mức khả dụng, giữ/giải phóng hạn mức | Ở phase 09 Soroban kiểm issuer, policy/version, attestation, hạn dùng và số vốn còn lại rồi giữ hạn mức nguyên tử. SQL phản chiếu trạng thái sau event xác nhận. Trước đó demo gắn rõ chế độ off-chain | Một ca giữ thành công, ca vượt vốn bị chặn, gửi lặp chỉ giữ một lần |
| Liên hệ DB–chain | Mapping private từ mã ngẫu nhiên dùng một lần sang record nghiệp vụ. Commitment từ payload chuẩn hóa, version và nonce riêng. Outbox và event cursor để retry/đối soát | Mất mạng giữa bước submit/confirm vẫn nối lại đúng transaction; không công bố Gmail, CCCD, ID nội bộ, FHS hay số tài khoản |
| Vốn, thanh toán và khóa | Ngân hàng sở hữu vốn. Con số trong contract là hạn mức demo. Khóa phát hành attestation và khóa quản trị tách vai; secret lưu ngoài Git/client | Sau bank SUCCESS mới consume reservation. Khi payout UNKNOWN phải đối soát trước retry/giải phóng. Thu hồi/expiry có giao dịch và audit |

## Đối chiếu đúng đề Ideathon

Nguồn là mục Track 5, phần custody và bảng cấu trúc slide của **Ideathon-Ung-Dung-Blockchain-Trong-Tai-Chinh.docx** trong Downloads của Bằng. Đề phân nhóm bắt buộc/khuyến khích/điểm cộng. Bảng dưới giữ nguyên mức yêu cầu và không tự gán điểm số.

| Mức và mục trong đề | Chất liệu FinTrust cần chuẩn bị |
|---|---|
| Track 5, quy tắc tài chính dùng Soroban; slide 4 bắt buộc | Demo hai hồ sơ tranh cùng hạn mức. Contract thi hành quy tắc vốn. Lưu contract ID, network, policy version và transaction xác nhận thật khi có Testnet. |
| Bắt buộc 1–3 và 5 | Tên dự án, ví dụ người vay chưa rõ khả năng đáp ứng gói, giải pháp và một hành trình iOS → Admin → ngân hàng → iOS. Nêu nguồn nếu dùng số liệu thị trường. |
| Bắt buộc 6 | Người vay phổ thông thuộc nhóm Non-Native, dùng tài khoản có khôi phục và không giữ khóa/tài sản số trong MVP. Phía tổ chức đề xuất mô hình đa chữ ký theo bảng của đề; sơ đồ chỉ rõ ai ký policy, ai ký attestation và cách thu hồi. Ghi riêng mô hình dự kiến và cơ chế thực sự demo được. |
| Bắt buộc 10 và 12 | Lender là đối tác vận hành đầu tiên dự kiến; mô tả nguồn vốn và trách nhiệm FinTrust. Nhóm xác nhận cơ chế doanh thu và tên/vai trò thành viên trước khi lên slide. |
| Khuyến khích 7–9 và 11 | Sơ đồ dữ liệu/khóa, so sánh với một sản phẩm có nguồn, rủi ro công khai dữ liệu trên chain, lộ trình và hạng mục cần thẩm định trước production. |
| Điểm cộng 13 | Video hoặc demo trực tiếp, bản ghi test hai nhánh duyệt/từ chối, chứng cứ Testnet kiểm tra được. Ghi rõ các dịch vụ đang giả lập. |
