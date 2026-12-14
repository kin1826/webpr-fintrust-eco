# FinTrust · Sơ đồ Smart Contract xét duyệt khoản vay

Thiết kế cho demo trên `develop` tại `6ee7f27`. FinTrust viết `LendingRules` bằng Rust/Soroban để thực thi các phép so sánh khi xét duyệt. Code tính FTS và Proof Contract hiện có phục vụ hai việc riêng là tính điểm và kiểm chứng bằng chứng hồ sơ. Ngân hàng xác nhận chuyển tiền, số tiền thực tế và kết quả thanh toán.

## Từ điểm FTS đến giải ngân

```mermaid
flowchart TD
    A["CCCD đã xác minh và liên kết ngân hàng"] --> B["PostgreSQL lưu FTS tổng, điểm thành phần và phiên bản dữ liệu"]
    B --> C["iOS hiển thị FTS tổng và nhận yêu cầu vay"]
    C --> D{"Hợp lệ và chưa có hồ sơ đang xử lý?"}
    D -->|Không| E["Báo lỗi hoặc yêu cầu chờ hồ sơ trước"]
    D -->|Có| F{"FTS đạt điểm sàn gói?"}
    F -->|Có| G["Soroban LendingRules kiểm điểm, nghĩa vụ và lịch sử trả nợ"]
    F -->|Không| H["TH3 · Backend ghi dưới sàn"]
    G -->|PASS| I["TH1 · Tạo báo cáo và tự duyệt FinTrust"]
    G -->|FAIL| J["TH2 · Tạo báo cáo kèm lý do"]
    G -->|Lỗi kỹ thuật| K["Giữ hồ sơ đang xử lý và đối soát hoặc thử lại"]
    H --> L["Tạo báo cáo và chuyển Admin FinTrust"]
    J --> L
    L --> M{"Admin chấp thuận chuyển tiếp?"}
    M -->|Không| N["Đóng hồ sơ và thông báo lý do"]
    M -->|Có| O["Chuyển hồ sơ và báo cáo cho ngân hàng"]
    I --> O
    O --> P{"Gói đã ủy quyền giải ngân tự động?"}
    P -->|Có| Q["Chờ giải ngân hoặc xác nhận điều khoản nếu còn thiếu"]
    P -->|Không| R{"Ngân hàng duyệt thủ công?"}
    R -->|Có| Q
    R -->|Không| N
    Q --> S["Ngân hàng xác nhận giải ngân"]
    S --> T["Kích hoạt khoản vay, tạo lịch trả nợ và ghi hoa hồng 0,5%"]
    T --> U["Cập nhật nghĩa vụ và FTS rồi mở quyền nộp hồ sơ mới"]
```

- **Trước khi xét duyệt** · Backend kiểm quyền, CCCD, consent, dữ liệu tài chính còn hiệu lực, trạng thái tổ chức và điều khoản gói. Khi một yêu cầu đã được nhận, yêu cầu khác nhận thông báo “Bạn đang có gói vay cần xử lý, vui lòng đợi”. Ngân hàng chỉ nhận trạng thái đang phân tích cho đến khi hồ sơ được chuyển tiếp chính thức.
- **TH1** · Contract `PASS`, hệ thống đánh dấu FinTrust đã duyệt và gửi hồ sơ cùng báo cáo sang ngân hàng. Admin có thể theo dõi.
- **TH2** · Contract `FAIL`, Admin xem báo cáo và các điều kiện chưa đạt. Quyết định chấp thuận, từ chối và lý do của Admin được lưu riêng với kết quả `FAIL`.
- **TH3** · Backend ghi `FLOOR_NOT_MET` rồi tạo báo cáo và chuyển Admin. Bằng chứng nộp hồ sơ vẫn đi qua Proof Contract nếu đã bật ghi bằng chứng. Kết quả xét duyệt ghi nhận nguồn là Backend.
- **Giải ngân** · Chế độ tự động bao gồm cả hồ sơ Contract duyệt và hồ sơ Admin chấp thuận ngoại lệ. Nội dung này phải hiện rõ trong bước ngân hàng xác nhận ủy quyền. Ngân hàng bắt đầu chuyển tiền ngay khi FinTrust đã duyệt và có chấp thuận điều khoản của người vay. `Đợi giải ngân` kéo dài đến lúc ngân hàng xác nhận thành công. Chế độ thủ công cần người có quyền ngân hàng xem báo cáo và quyết định. Kết quả chuyển tiền chưa rõ giữ khóa hồ sơ đến khi đối soát xong.

## Tổ chức `LendingRules`

```mermaid
flowchart LR
    W["Backend Worker được cấp quyền"] --> A["authority · xác minh người gọi và dữ liệu"]
    subgraph C["LendingRules · Rust/Soroban"]
        A --> P["policy · điều khoản và phiên bản gói"]
        P --> S["eligibility · FTS tổng và điểm thành phần"]
        S --> B["borrower_state · khoản đang vay và nghĩa vụ dự kiến"]
        B --> R["repayment · quá hạn hiện tại và lịch sử trễ"]
        R --> D["decision · PASS / FAIL và mã lý do"]
    end
    D --> X["Backend lưu kết quả và điều phối xét duyệt"]
    X --> Y["Proof Contract · hash của hồ sơ và sự kiện khoản vay"]
```

| Module | Điều kiện dự kiến | Dữ liệu và kết quả |
| --- | --- | --- |
| `authority` | Người cập nhật policy và worker xét duyệt được cấp quyền tương ứng. Hồ sơ, policy và snapshot khớp nhau. Snapshot còn hiệu lực và mang đúng phiên bản trạng thái đã đồng bộ. | Lỗi quyền, sai phiên bản hoặc dữ liệu cũ trả lỗi riêng để Backend xử lý và lấy lại dữ liệu. |
| `policy` | So sánh số tiền và kỳ hạn theo chính sách đã cố định của phiên bản gói. Kiểm FTS tổng với sàn của ngân hàng. | Mỗi quyết định gắn với phiên bản gói và phiên bản bộ luật. Điều kiện bắt buộc như hồ sơ sai danh tính hoặc sai điều khoản dừng ở bước kiểm tra hợp lệ. |
| `eligibility` | So từng điểm thành phần với ngưỡng tương ứng. Ví dụ điều kiện có thể cấu hình gồm điểm khả năng trả nợ, tiết kiệm, quỹ dự phòng và ổn định thu nhập. | Cấu hình bộ luật ghi rõ tên trường, thang điểm và ngưỡng. Thiếu dữ liệu hoặc cấu hình thì trả trạng thái cần bổ sung. |
| `borrower_state` | Kiểm trạng thái đang vay FinTrust, dư nợ, nghĩa vụ hiện tại và nghĩa vụ dự kiến khi cộng khoản mới. Kiểm phiên bản trạng thái dùng để xét. | Có khoản đang vay là dữ liệu đầu vào. Kết quả phụ thuộc vào nghĩa vụ thực tế và giới hạn của policy. Backend giữ khóa xử lý theo người vay để hai hồ sơ không dùng cùng dữ liệu cũ. |
| `repayment` | So trạng thái quá hạn, số ngày trễ và lịch sử đã trả bù với chính sách đang áp dụng. | Bản ghi mỗi ngày theo mã kỳ trả và ngày nghiệp vụ chỉ được ghi một lần. Trả bù đóng đợt quá hạn, giữ lịch sử để tính FTS và xét hồ sơ sau. |
| `decision` | Trả `PASS` khi mọi điều kiện đều đạt hoặc `FAIL` kèm mã cho từng điều kiện tài chính chưa đạt. | Khóa đánh giá theo mã hồ sơ và lần xét. Gửi lại cùng đầu vào đọc lại cùng kết quả. Cùng mã lần xét với đầu vào khác trả xung đột. |

**Giao diện dự kiến.** `register_policy` lưu bộ luật bất biến theo phiên bản. `sync_borrower_revision` đồng bộ số phiên bản trạng thái tăng dần theo mã người vay dùng riêng cho demo. `evaluate` nhận mã hồ sơ, phiên bản policy và snapshot được xác nhận, so phiên bản snapshot với trạng thái đã đồng bộ, rồi tự so sánh các giá trị. `get_decision` phục vụ khôi phục sau lỗi RPC. Có thể bổ sung rule bằng phiên bản mới và kiểm lại ba nhánh demo bằng bộ dữ liệu mẫu. Tên hàm và các mã lỗi là đề xuất trước khi chốt ABI.

**Snapshot và khoản vay tiếp theo.** Trong cùng giao dịch nhận hồ sơ, Backend khóa người vay, kiểm hồ sơ đang chạy và chốt phiên bản gói cùng snapshot. Trạng thái bảo vệ kéo dài qua bước phân tích, chờ ngân hàng xét và chờ giải ngân. Khoản đã giải ngân cập nhật dư nợ, nghĩa vụ định kỳ, trạng thái đang vay và FTS. Backend chỉ mở quyền nộp tiếp khi dữ liệu mới sẵn sàng. Các khoản nợ ngoài FinTrust được đưa vào nghĩa vụ nếu nguồn dữ liệu xác nhận. Đối chiếu khoản nợ đã xuất hiện ở cả nguồn ngân hàng và FinTrust để tính đúng một lần.

**Dữ liệu demo.** PostgreSQL giữ CCCD, báo cáo, điểm chi tiết, số liệu tài chính và ánh xạ mã tham chiếu. Stellar Testnet nhận dữ liệu đánh giá tổng hợp từ kịch bản giả lập và bằng chứng sự kiện theo mã tham chiếu. Đầu vào lời gọi contract nằm trong giao dịch Stellar. Triển khai ngoài demo cần một thiết kế riêng cho dữ liệu tài chính thật. [Giao dịch Stellar](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions)

## Báo cáo, gói vay và theo dõi khoản vay

| Màn hình hoặc tác vụ | Nghiệp vụ demo |
| --- | --- |
| Gemini và PDF | Dùng chung mẫu báo cáo đang có, sau đó thay bằng mẫu Bằng cung cấp. Backend điền số tiền, điểm, kết quả từng rule và lịch sử từ dữ liệu đã chốt. Gemini diễn giải bằng dữ liệu giả lập theo cấu trúc cố định. Bản Admin có khi phân tích xong. Bản ngân hàng chỉ mở khi hồ sơ được chuyển tiếp và theo quyền. Nếu Gemini lỗi hoặc hết quota, PDF vẫn tạo từ dữ liệu đã chốt. [Điều khoản Gemini API](https://aistudio.google.com/docs/terms#data-use-unpaid) |
| Tạo gói trên Web | Năm bước có tiến trình gồm **Thông tin → Kỳ vọng → Điểm sàn → Giải ngân → Xác nhận**. Tự nhập điểm yêu cầu checkbox xác nhận cách tính. Trong panel công thức, **Đồng ý** đóng panel để ngân hàng tự tick. **FinTrustAI phân tích** chuyển sang mục gợi ý và chạy khi đủ dữ liệu. Có nút phân tích riêng trong form. Sửa nội dung dùng để gợi ý thì yêu cầu phân tích hoặc xác nhận lại. Chế độ tự động chỉ được chọn sau khi đồng ý panel chính sách. Bước cuối có checkbox chấp thuận riêng và đường dẫn xem chính sách. |
| Phiên bản gói và tổ chức | Gói đã công bố giữ nguyên nội dung. Ẩn gói dừng nhận mới. Điều kiện mới được công bố thành phiên bản mới. Khoản cũ tiếp tục theo điều khoản đã chốt. Admin có thể tạm dừng nhận hồ sơ của tổ chức để ẩn toàn bộ gói. Ngừng hẳn chỉ khi hồ sơ đang xử lý và khoản vay chưa tất toán đã được giải quyết. |
| Hoa hồng | Khi ngân hàng xác nhận giải ngân, Backend ghi một khoản phải thu bằng **0,5% số tiền thực tế**, ví dụ **50.000.000 ₫ → 250.000 ₫**. Mã giao dịch giải ngân ngăn cộng trùng. Admin xem phát sinh, đã nhận, chưa nhận và chi tiết theo ngân hàng hoặc khoản vay. |
| Free và AutoPay | Free nhắc trước 3 và 1 ngày. AutoPay thêm mốc 10 và 5 ngày, cảnh báo số dư và thanh toán theo ủy quyền. Giả định demo là **19.000 ₫ một lần cho toàn kỳ hạn của một khoản vay**. Khoản khác đăng ký riêng. Nếu đã trả tay, bỏ lệnh AutoPay. Hai gói đều nhận nhắc quá hạn và áp dụng cùng luật chậm trả. |
| Chậm trả | Tác vụ theo lịch kiểm kết quả từ ngân hàng mô phỏng. Mỗi ngày kỳ trả còn quá hạn tạo sự kiện bằng chứng trên Blockchain và thông báo theo mã kỳ trả/ngày. Trả bù giữ lịch sử. Backend tính lại FTS và Contract xét lịch sử trễ trong lần vay kế tiếp. |
| Quyền ngân hàng | Owner/Manager quản lý gói, phiên bản, báo cáo, thống kê và xuất Excel trong phạm vi tổ chức. Staff chỉ xem hồ sơ và báo cáo được phân công cần duyệt thủ công. Hồ sơ giải ngân tự động hiển thị cho người có quyền theo dõi. Backend kiểm quyền tại các API. |

## Các ca cần chạy khi nghiệm thu

1. **TH1** · Hồ sơ đủ sàn và đạt từng rule đi qua Contract. Với gói tự động, xác nhận giải ngân, hoa hồng và cập nhật FTS. Với gói thủ công, kiểm hồ sơ xuất hiện trong hàng chờ ngân hàng.
2. **TH2 và TH3** · Thử Admin từ chối có lý do và chấp thuận chuyển tiếp ở mỗi nhánh. Kiểm TH3 không có lần gọi `evaluate`. Kiểm cả hai chế độ giải ngân sau khi Admin duyệt.
3. **Hai hồ sơ đồng thời** · Hai gói khác nhau, cùng một người vay. Chỉ một hồ sơ được nhận. Sau giải ngân, hồ sơ mới dùng snapshot có khoản nợ vừa giải ngân. Thử cả kịch bản giải ngân chưa rõ và ngân hàng gửi lại xác nhận.
4. **AutoPay và trễ hạn** · Kiểm các mốc nhắc theo gói, thiếu số dư, trả tay trước lịch AutoPay, ghi bằng chứng từng ngày, trả bù và lần xét sau có lịch sử trễ.
5. **Ngân hàng và phiên bản** · Tạo gói bằng hai cách chọn sàn, đổi kỳ vọng rồi kiểm gợi ý cũ hết hiệu lực, xác nhận tự động, ẩn gói cũ, giữ điều khoản khoản đang vay, thử quyền Staff và xuất Excel của Owner/Manager.
6. **Đối soát và phân quyền** · Gom các lần gửi lại RPC, sự kiện ngân hàng và job báo cáo. Kiểm nhật ký thiếu hay trùng và thử truy cập PDF trước khi ngân hàng nhận chính thức.

## Tham số cần bổ sung

- Bảng công thức và ngưỡng từng thành phần, giới hạn nghĩa vụ, khoảng thời gian xét lịch sử và mức ảnh hưởng của quá hạn. Bộ demo có thể dùng cấu hình kịch bản riêng trong lúc chờ số chính thức.
- Mẫu PDF khi thư mục báo cáo được bổ sung. Hiện có template nội bộ và dữ liệu điểm tổng làm mốc tích hợp. [API lưu FTS](../../services/api/src/score-v04.mjs) · [Engine FTS hiện tại](../../services/api/src/score-engine-v04.mjs) · [API báo cáo](../../services/api/src/application-reports-v02.mjs)
- Bản đính kèm đề xuất quyền tự động riêng cho ngoại lệ. Thiết kế demo ở trên áp dụng yêu cầu trong tin nhắn là một chế độ tự động bao gồm cả quyết định của Contract và của Admin FinTrust. Gói ngân hàng hiển thị phạm vi này trước khi nhận xác nhận.
