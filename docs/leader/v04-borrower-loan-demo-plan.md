# FinTrust · Kế hoạch demo từ đăng ký đến duyệt khoản vay

**Ngày 09/12/2026 · Bản đề xuất để Bằng duyệt · Baseline `develop` tại `5588874` (v0.3)**

> **Cập nhật phạm vi.** Dùng [kế hoạch xác minh căn cước trước](./v04-identity-first-plan.md) để giao việc ở đợt này. Các ngưỡng điểm trong tài liệu này là đề xuất nhãn hiển thị. Phương án Backend tự tính FHS và dùng `minFhs=70` trong các mục bên dưới là đề xuất cũ, đã được thay bằng hướng thiết kế công thức trên Smart Contract và chính sách của từng đối tác ở đợt sau.

## 1. Phạm vi đã hiểu

Người vay đăng ký mới trên iOS, bổ sung hồ sơ, chụp hai mặt căn cước mẫu, đồng ý liên kết ngân hàng mẫu, nhận điểm sức khỏe tài chính (FHS) do Backend tính, chọn gói phù hợp và nộp hồ sơ. FinTrust Admin xét duyệt trên Web, sau đó người có quyền của tổ chức cho vay xác nhận. iOS hiển thị kết quả từ cùng hệ thống. Mốc kết thúc đề xuất là **ngân hàng mẫu đã đồng ý, hồ sơ chờ người vay chấp nhận điều khoản**.

Số điện thoại, nghề nghiệp, kết quả xác minh, liên kết mẫu, điểm và trạng thái khoản vay đều phải đọc lại được sau khi đăng xuất. Dữ liệu đầu vào tài chính lấy từ 10 bộ tổng hợp trong PostgreSQL. Phép tính FHS chạy trên Backend với phiên bản công thức xác định. Điểm thu được có giá trị trong demo FinTrust. Dữ liệu và quyết định mang nhãn mô phỏng ở các màn có thể bị hiểu là xác minh, liên kết hoặc duyệt thật.

## 2. Code hiện tại làm được tới đâu

| Phần | Hiện trạng đã đọc trong repo |
| --- | --- |
| Hồ sơ iOS | `AuthAndProfileView.swift` có ô số điện thoại và nghề nghiệp. `AppState.swift` gọi `PUT borrower/profile` chỉ với tên và số điện thoại. Nghề nghiệp chỉ nằm trong state. API v1 có route hồ sơ, còn `services/api/src/v02-server.mjs` chưa đăng ký `GET/PUT /borrower/profile`. Schema `borrowers` chưa có các trường hồ sơ cần lưu. Đây là chỗ lệch giữa iOS và API v2. |
| Xác minh căn cước | `KycVerificationView.swift` nhận số hoặc mã. API v2 nhận `PASS/RETRY`, lưu trạng thái và có thể tạo sẵn tài khoản `****0001`. Chưa có luồng chụp hai mặt và xác nhận bản xem trước. |
| Liên kết ngân hàng | API v2 đã có `BANK_READ`, kiểm tra căn cước và quyền sở hữu tài khoản, rồi tạo snapshot từ tài khoản mẫu có sẵn. Chưa có đường nhập ngân hàng và số tài khoản theo flow mới. |
| FHS | `borrower-v02.mjs` gán `82` khi snapshot có thu nhập, hoặc trả thiếu dữ liệu. Schema có `financial_snapshots`, `fhs_models` và `fhs_assessments`, điểm từ 0–100. Tài liệu có công thức tổng hợp và ghi bảng quy đổi chưa được duyệt. |
| Nộp và duyệt | API v2 đã lưu `fhs_assessment_id` khi nộp, kiểm trạng thái KYC, tài khoản, consent, sự sẵn sàng của FHS, số tiền và kỳ hạn. Chưa có kiểm **ngưỡng FHS của gói** trong đường nộp này. Admin và bên cho vay có luồng quyết định theo quyền, gồm bước xem PDF. Web portal v2 có giao diện duyệt. |
| Stellar | Khi bật tích hợp blockchain, API nộp hồ sơ tạo outbox để ghi bằng chứng phiên bản v0.3. Bằng chứng xác nhận tính toàn vẹn của payload nộp đã định nghĩa; quyết định duyệt lấy từ PostgreSQL. |

Đối chiếu tĩnh với [API hồ sơ và onboarding](../../services/api/src/borrower-v02.mjs), [router v2](../../services/api/src/v02-server.mjs), [iOS AppState](../../apps/ios/FinTrust/App/AppState.swift), [luồng nộp hồ sơ](../../services/api/src/applications-v02.mjs), [quyết định của ngân hàng](../../services/api/src/disbursements-v02.mjs) và [thiết kế FHS](../v0.2/DESIGN.md).

## 3. Luồng iOS đề xuất

### A. Đăng ký và bổ sung hồ sơ

1. Dùng luồng đăng ký và đăng nhập hiện có. Ở **Tài khoản → Thông tin cá nhân**, cho nhập họ tên, ngày sinh, số điện thoại và nghề nghiệp. Email hiển thị theo tài khoản đăng nhập.
2. API v2 lưu hồ sơ của chính người đăng nhập. Số điện thoại Việt Nam hỗ trợ nhập `0…` hoặc `+84…` và chuẩn hóa khi lưu. Hiển thị tiếng Việt, ngày theo `dd/MM/yyyy`, kiểm ngày sinh hợp lệ. Số điện thoại ở bước này là thông tin liên hệ tự khai.
3. Sau khi xác nhận căn cước mẫu, các thay đổi họ tên hoặc ngày sinh đi qua trạng thái cần xác minh lại. Điện thoại và nghề nghiệp vẫn sửa được. Các hồ sơ vay đã nộp giữ bản đánh giá đã chốt.

### B. Xác minh căn cước theo ảnh tham chiếu

1. **Tài khoản → Xác minh căn cước → Bắt đầu.** Màn hướng dẫn cho biết dùng thẻ in minh họa có chữ `MẪU`, đặt thẻ vào khung và tránh lóa.
2. **Chụp mặt trước → Dùng ảnh này hoặc Chụp lại → Chụp mặt sau → Dùng ảnh này hoặc Chụp lại.** Cả hai bước bắt buộc. Bản trình diễn dùng camera iPhone với thẻ in mẫu. Simulator có hai ảnh mẫu riêng trong cấu hình demo để đội phát triển chạy cùng flow. Xử lý từ chối quyền camera, hủy và quay lại.
3. **Kiểm tra thông tin.** Giữ đúng họ tên và ngày sinh từ hồ sơ FinTrust của chính tài khoản. Số căn cước mô phỏng là một chuỗi ổn định theo người dùng trong môi trường demo, đúng 12 chữ số và bắt đầu bằng `04`, dạng `04xxxxxxxxxx`. `04` là quy ước trình diễn. Số định danh chính thức gồm 12 chữ số và do cơ quan có thẩm quyền xác lập. [Luật Căn cước](https://vanban.chinhphu.vn/?classid=1&docid=209628&pageid=27160&typegroupid=3), [Nghị định 70/2024/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=210497&pageid=27160).
4. **Xác nhận → Đã xác minh mô phỏng → Liên kết ngân hàng.** Backend lưu kết quả theo phiên xác minh và phiên bản hồ sơ. Màn xem trước ghi rõ họ tên và ngày sinh lấy từ hồ sơ. Ảnh dùng để minh họa thao tác, giữ tạm trên thiết bị và bỏ khi hoàn tất hoặc hủy. Demo dùng xác nhận hai bước chụp, chưa cần selfie, OCR, NFC hoặc VNeID. Giao diện dùng nền trắng, Navy và Emerald của FinTrust, với số bước, nút chụp lớn và trạng thái dễ đọc.

### C. Liên kết ngân hàng theo số người dùng nhập

1. **Liên kết ngân hàng → Đang chuẩn bị liên kết → Chọn ngân hàng.** Spinner đầu phản ánh tải danh sách ngân hàng mẫu, có nút thoát và thử lại nếu lỗi. Trạng thái **Đang liên kết** dùng sau khi đồng ý và app thực sự đang chờ API.
2. Nhập **số tài khoản mẫu** bằng bàn phím số. Màn demo cung cấp mã/số mẫu để gõ thử. Giữ số 0 đầu, đối chiếu ngân hàng và số đã nhập với danh mục demo, sau đó hiển thị tên ngân hàng và bốn số cuối. Số không thuộc bộ mẫu có lỗi rõ ràng để người dùng chọn lại. Tài khoản được ghi theo lựa chọn và số vừa nhập, thay cho cơ chế cấp sẵn `****0001`.
3. Màn **Quyền truy cập dữ liệu** nêu nguồn dữ liệu, nhóm trường, mục đích tính FHS, thời hạn, bên được xem, cách hủy và kết quả khi hủy. Hai lựa chọn **Đồng ý và liên kết** hoặc **Quay lại**. API chỉ ghi liên kết khi nhận sự chấp thuận và mọi điều kiện hợp lệ, bao gồm quyền đọc tín dụng khi kịch bản có nhóm dữ liệu đó. Dùng consent riêng theo mục đích cho việc chấm điểm và chia sẻ với tổ chức cho vay lúc nộp hồ sơ.
4. Sau khi Backend trả kết quả, hiển thị **Đã liên kết mô phỏng**, tên ngân hàng, bốn số cuối, trạng thái dữ liệu và nút **Xem sức khỏe tài chính**. Từ chối, hết hạn, hủy liên kết hoặc retry có trạng thái riêng. Dùng khóa idempotency cho thao tác ghi. Số tài khoản đầy đủ chỉ dùng trong bước tra danh mục mẫu. Bản ghi người dùng giữ mã tham chiếu và số đã che.

## 4. Dữ liệu mẫu và phạm vi Việt Nam

Đề xuất **một bảng nguồn** `fintrust.demo_financial_profiles` với 10 kịch bản phiên bản hóa và seed có thể chạy lại. Mỗi kịch bản có `scenarioCode`, `datasetVersion`, nguồn dữ liệu, nội dung tổng hợp hoặc lịch sử giao dịch, các khoản nợ và trạng thái đầy đủ dữ liệu. Mã ngân hàng và số tài khoản mẫu chọn kịch bản. Backend sao chép kết quả vào `financial_snapshots` của người vay, gắn với `bank_accounts`, `consents` và `fhs_assessments`. Mỗi người giữ snapshot và điểm riêng, kể cả khi dùng chung một kịch bản. Quan hệ dùng ID của người vay, ngân hàng và mã kịch bản. Tên, CCCD và số điện thoại dùng cho hồ sơ, ngoài đầu vào tính FHS.

| Nhóm | Trường tối thiểu |
| --- | --- |
| Tín dụng | Danh sách khoản vay đang mở, số tiền vay gốc, số phải trả mỗi tháng, dư nợ hiện tại và tình trạng trả nợ. Có phân biệt nguồn xác nhận **không có khoản vay** với **chưa có dữ liệu**. |
| Tài chính | Chuỗi thu nhập theo tháng, chi tiêu thường xuyên và chi tiêu thiết yếu, số dư thanh khoản tại thời điểm chụp dữ liệu. Dùng VND, mốc thời gian và nguồn rõ ràng. |
| Lịch sử giao dịch | Kịch bản chỉ có sao kê sinh chuỗi giao dịch có ngày, số tiền, chiều tiền, nhóm và mã giao dịch. Phân loại lương hoặc thu nhập, nhu yếu, khoản trả nợ đã nhận diện và chuyển tiền nội bộ. Loại giao dịch trùng và tránh đếm chuyển nội bộ thành thu nhập. Lấy số dư từ nguồn có số dư mốc hoặc chuỗi số dư đáng tin. Đánh dấu chưa biết dư nợ và tình trạng quá hạn khi sao kê thiếu bằng chứng, đồng thời tiếp nhận dữ liệu nghĩa vụ riêng nếu có. |

| Kịch bản seed | Mục đích demo |
| --- | --- |
| `VN01` · Lương đều, nợ nhẹ | Ca chính đăng ký mới, đủ dữ liệu, nộp và duyệt. |
| `VN02` · Thu nhập kinh doanh đều | Thử nguồn thu ngoài lương. |
| `VN03` · Thu nhập thời vụ | Thử độ biến động giữa các tháng. |
| `VN04` · Nghĩa vụ nợ cao | Thử điều kiện FHS của gói và phản hồi khi chưa đạt. |
| `VN05` · Số dư dự phòng thấp | Thử tác động của quỹ dự phòng. |
| `VN06` · Có khoản trả trễ | Hiển thị trạng thái tín dụng để người duyệt tham khảo. Tác động tới điểm hoặc điều kiện gói theo quy tắc được chốt. |
| `VN07` · Không có khoản vay | Phân biệt nghĩa vụ nợ bằng 0 với thiếu dữ liệu. |
| `VN08` · Chỉ có giao dịch | Thử phân loại và hiển thị dữ liệu còn thiếu nếu sao kê chưa đủ. |
| `VN09` · Thiếu thu nhập | Trả `INSUFFICIENT_DATA`, hướng dẫn người dùng bổ sung nguồn. |
| `VN10` · Thu nhập bằng 0 | Thử quy tắc mẫu số bằng 0, đề xuất trả `INSUFFICIENT_DATA` trong MVP. |

**Demo tại Việt Nam chỉ cần một nguồn ngân hàng mẫu**, có thể đặt vài tên ngân hàng hư cấu để chọn trên iOS. Thiết kế lớp đọc dữ liệu để sau này đổi sang sandbox hoặc đối tác. Nếu cần tích hợp thật, ưu tiên một ngân hàng hoặc công ty tài chính theo khả năng cấp dữ liệu và thỏa thuận. Lịch sử tín dụng liên tổ chức là nhánh riêng để đánh giá với đối tác có quyền và CIC qua kênh được phép. Ví điện tử bổ sung dòng tiền cho nhóm có nhu cầu. Ví crypto để sau, khi đã có chính sách dữ liệu và định giá riêng. Các nhánh này nằm ngoài mốc demo. [Thông tư Open API ngành ngân hàng](https://vanban.chinhphu.vn/?classid=1&docid=212621&pageid=27160&typegroupid=6), [quy định về thông tin tín dụng](https://vanban.chinhphu.vn/?classid=0&docid=209158&pageid=27160) và [bản sửa đổi năm 2026](https://vanban.chinhphu.vn/?docid=219435&orggroupid=4&pageid=27160).

## 5. Tính FHS và đưa vào xét duyệt

Repo ghi công thức thang **0–100**: `FHS = 0.30 × D + 0.25 × A + 0.25 × R + 0.20 × I`. `D`, `A`, `R`, `I` là **điểm thành phần sau quy đổi**, tương ứng với tỷ lệ trả nợ trên thu nhập (DTI), tỷ lệ tiết kiệm (SR), số tháng dự phòng (EF) và độ ổn định thu nhập (CV). Cố định quy tắc theo phiên bản và kiểm ví dụ `D=A=R=I=80 → FHS=80`. [Thiết kế FHS](../v0.2/DESIGN.md), [ngữ cảnh dự án](../v0.2/reference/project-context.md).

### Bảng quy đổi đề xuất `FHS-DEMO-0.2`

Dùng bảng dưới đây cho dữ liệu tổng hợp của FinTrust. Đây là các ngưỡng do dự án đề xuất để trình diễn. Sau khi nhóm Kinh tế chốt quy tắc riêng, tạo phiên bản model khác và giữ nguyên kết quả đã gắn với hồ sơ cũ.

Lấy sáu tháng lịch đã kết thúc gần nhất theo giờ Việt Nam, đơn vị VND. Thu nhập là thu nhập ròng nhận được từ các nguồn đã phân loại. Khoản vay giải ngân, chuyển tiền giữa các tài khoản của cùng người và giao dịch đảo/hoàn không được tính thành thu nhập. Chi tiêu là chi ra ngoài đã được phân loại, tách riêng khoản trả nợ để tránh trừ hai lần. Nghĩa vụ trả nợ là số phải trả theo tháng của các khoản đang mở tại ngày chụp snapshot, dùng nhất quán trong ba chỉ số đầu.

| Chỉ số gốc | Cách tính để quy đổi |
| --- | --- |
| `DTI` | Tổng số phải trả nợ mỗi tháng ÷ thu nhập ròng trung bình tháng. Tên đầy đủ trên demo là tỷ lệ nghĩa vụ nợ trên thu nhập ròng. [CFPB giải thích cách tính DTI trên thu nhập gộp](https://www.consumerfinance.gov/ask-cfpb/what-is-a-debt-to-income-ratio-en-1791/). |
| `SR` | (Thu nhập ròng trung bình tháng − chi tiêu trung bình tháng chưa gồm trả nợ − số phải trả nợ mỗi tháng) ÷ thu nhập ròng trung bình tháng. Có thể âm. |
| `EF` | Số dư thanh khoản khả dụng cuối kỳ ÷ (chi thiết yếu trung bình tháng chưa gồm trả nợ + số phải trả nợ mỗi tháng). Kết quả tính theo tháng. |
| `CV` | Độ lệch chuẩn tổng thể của sáu tháng thu nhập ròng ÷ thu nhập ròng trung bình tháng. CV thấp nghĩa là thu nhập đều hơn trong kỳ quan sát. |

Mỗi ô mô tả ngưỡng của một chỉ số độc lập. Ví dụ DTI 20% cho `D=85`, kể cả khi SR cho số điểm khác.

| Điểm thành phần | `D` · DTI | `A` · SR | `R` · EF | `I` · CV |
| ---: | --- | --- | --- | --- |
| **100** | ≤ 15% | ≥ 25% | ≥ 6 tháng | ≤ 5% |
| **85** | > 15% đến 25% | ≥ 15% và < 25% | ≥ 3 và < 6 tháng | > 5% đến 15% |
| **65** | > 25% đến 35% | ≥ 5% và < 15% | ≥ 1 và < 3 tháng | > 15% đến 30% |
| **40** | > 35% đến 50% | ≥ 0% và < 5% | ≥ 0,5 và < 1 tháng | > 30% đến 50% |
| **0** | > 50% | < 0% | < 0,5 tháng | > 50% |

- So ngưỡng trên chỉ số trước khi làm tròn để hiển thị. Tính tổng theo trọng số rồi làm tròn đến số nguyên gần nhất, với `x,5` làm tròn lên. Dùng cùng một số nguyên cho API, giao diện và điều kiện nộp. Giữ chỉ số gốc và điểm thành phần trong bản đánh giá để đối chiếu.
- Trả `INSUFFICIENT_DATA` với `score=null` nếu thiếu dữ liệu cần tính, thiếu tháng, thu nhập trung bình bằng 0 hoặc mẫu số EF bằng 0. Tháng có dữ liệu xác nhận thu nhập bằng 0 vẫn tính trong CV nếu thu nhập trung bình dương. Khoản nợ bằng 0 cần nguồn xác nhận. Đánh giá dùng tối đa 30 ngày kể từ thời điểm chụp snapshot và chỉ khi consent nguồn còn hiệu lực, liên kết còn hoạt động.
- Dư nợ và trạng thái trả trễ hiển thị trong báo cáo cho vai trò được phép. Áp dụng đúng bốn thành phần ở phiên bản này. Mọi quy tắc bổ sung về nợ quá hạn hoặc nghĩa vụ của khoản vay mới cần phiên bản chính sách riêng.

### Ý nghĩa điểm tổng và cách dùng trong demo

| FHS tổng | Nhãn iOS/Web đề xuất |
| --- | --- |
| **85–100** | Tốt |
| **70–84** | Khá |
| **50–69** | Cần cải thiện |
| **0–49** | Cần củng cố dòng tiền |
| **Chưa có điểm** | Chưa đủ dữ liệu để tính |

**100 điểm** cần cả bốn chỉ số đạt hàng 100. **Từ 85 điểm** thuộc nhóm Tốt theo tổng trọng số. Gói vay dùng một điều kiện riêng. Đề xuất cấu hình gói demo chính với `minFhs=70` trong phiên bản gói. Điểm 70 là đủ điều kiện về FHS. Backend kiểm tiếp các điều kiện khác khi nộp, sau đó Admin và bên cho vay xét duyệt.

| Ca | Đầu vào theo tháng và số dư cuối kỳ | Kết quả để đối chiếu |
| --- | --- | --- |
| `VN01` | Thu nhập đều 15 triệu trong sáu tháng, chi tiêu 9 triệu (gồm 6 triệu thiết yếu), trả nợ 3 triệu, số dư 36 triệu. | DTI 20%, SR 20%, EF 4 tháng, CV 0%. Điểm thành phần `85/85/85/100`, FHS **88**, đạt ngưỡng gói mẫu. |
| `VN04` | Thu nhập luân phiên 12 và 18 triệu trong sáu tháng, chi tiêu 7,5 triệu (gồm 6 triệu thiết yếu), trả nợ 6 triệu, số dư 24 triệu. | DTI 40%, SR 10%, EF 2 tháng, CV 20%. Điểm thành phần `40/65/65/65`, tổng 57,5 làm tròn thành **58**, dưới ngưỡng. |
| `VN09` / `VN10` | Thiếu dữ liệu thu nhập / sáu tháng thu nhập bằng 0. | `score=null`, `INSUFFICIENT_DATA`, nêu lý do tương ứng. |

Ca biên cho Backend gồm DTI đúng 15% và vừa trên 15%, SR đúng 0% và vừa dưới 0%, EF đúng 3 tháng, CV đúng 5% và điều kiện gói với FHS 69 và 70.

### Lưu điểm và nối vào hồ sơ vay

- **Tính và tra cứu** theo chuỗi dữ liệu gốc → snapshot → chỉ số → điểm thành phần → FHS. Backend lưu phiên bản model, phiên bản dữ liệu, thời điểm tính và lý do nếu chưa đủ dữ liệu. Kết quả demo phải phân biệt điểm gán sẵn đời cũ và điểm được tính từ snapshot. iOS và Web dùng thang 100 do v2 quy định, kể cả điểm thấp. Điểm tính lại dùng cho lần nộp mới; hồ sơ cũ đọc theo assessment được gắn lúc nộp.
- **Dùng điểm để đi vay** bằng một gói mẫu có ngưỡng FHS được lưu và khóa theo phiên bản gói. Backend cung cấp kết quả phù hợp và kiểm lại lúc gửi, với FHS của chính người vay, thuộc nguồn còn hiệu lực. Đồng thời kiểm số tiền, kỳ hạn, tài khoản và consent. Khi chưa đủ dữ liệu hoặc dưới ngưỡng, iOS giải thích lý do và vẫn cho xem gói. Ngưỡng gói là điều kiện nộp, quyết định duyệt vẫn do người có quyền thực hiện.
- **Duyệt trên Web** theo luồng hiện hành **Chờ FinTrust xét duyệt → Chờ ngân hàng xác nhận → Chờ người vay chấp nhận điều khoản**. Dùng cùng mã hồ sơ và báo cáo. Chỉ vai trò được phép thấy điểm/phiên bản/điều kiện cần để review. Kiểm tra kết quả đồng bộ về iOS sau cả hai quyết định, và một ca từ chối nếu demo cần.
- **Bằng chứng Stellar** có thể trình diễn trên cùng hồ sơ mẫu với payload nộp v0.3 và outbox hiện tại. CCCD, ảnh, số tài khoản, dữ liệu tài chính, FHS và quyết định duyệt đều xử lý ngoài chuỗi. Smart contract hiện xác minh bằng chứng của lần nộp, còn Backend và người có quyền xử lý nghiệp vụ duyệt.

## 6. Thứ tự thực hiện và mốc Bằng kiểm thử

Đề xuất dùng các phiên hiện có gồm **Leader + Backend + iOS**, thêm **Web** khi cần chỉnh màn duyệt hoặc hiển thị điểm. Backend sở hữu `services/api/`, `supabase/` và hợp đồng `packages/contracts/v0.2/`. iOS sở hữu `apps/ios/`. Web sở hữu `apps/web/`. Leader quản lý kế hoạch, nghiệm thu và tích hợp. Worker Blockchain tham gia khi demo cần kiểm Stellar hoặc có yêu cầu mới về hợp đồng.

| Phase | Đầu ra và thứ tự |
| --- | --- |
| **1 · Hồ sơ API v2** | Backend chốt `GET/PUT /borrower/profile`, tên trường `fullName`, `dateOfBirth`, `phone`, `occupationSummary` và mã lỗi. iOS nối form, đọc lại sau đăng nhập và xử lý lỗi lưu. |
| **2 · Camera và xác minh** | Backend công bố API tạo/xem/xác nhận phiên KYC mẫu và điều kiện xác minh lại. iOS làm hướng dẫn, hai màn chụp, xem thông tin và hoàn tất. Hai bên có thể chuẩn bị song song sau khi chốt DTO. |
| **3 · Ngân hàng và seed** | Backend tạo danh mục 10 kịch bản, consent và liên kết theo số mẫu, lưu tài khoản đã che và snapshot. iOS làm chọn ngân hàng, nhập số, consent, loader và màn kết quả. **Dừng ở Mốc 1** khi đăng ký mới chạy đến liên kết thành công. |
| **4 · Tính FHS** | Backend dùng bảng `FHS-DEMO-0.2` ở mục 5 làm phương án triển khai demo, chạy engine trên snapshot và công bố DTO score có `score`, `scaleMax`, `readiness`, `modelVersion`, `assessedAt`, lý do nếu thiếu. iOS hiển thị điểm, giải thích và trạng thái lỗi. |
| **5 · Gói và duyệt** | Backend kiểm ngưỡng theo phiên bản gói khi nộp. iOS dùng kết quả phù hợp và hiển thị quyết định. Web kiểm portal v2 dùng cùng điểm và hồ sơ, chỉnh DTO/UI nếu cần, tái dùng luồng duyệt hiện có. |
| **6 · Tích hợp demo** | Leader chạy toàn luồng bằng tài khoản mới trên cùng môi trường, rồi nộp ca thiếu dữ liệu hoặc không đạt. Nếu có Stellar, xác minh bằng chứng của chính hồ sơ vừa nộp. **Dừng ở Mốc 2** để Bằng diễn lại và duyệt kết quả. |

Phases 1–3 đi liền nhau trước Mốc 1. Phases 4–6 đi liền nhau trước Mốc 2 khi có bảng quy đổi. Khi giao worker, Leader công bố phiên bản API và mốc bàn giao trong file `mes.md` của đợt triển khai, dùng `READY` kèm commit, hợp đồng và kết quả kiểm tra. Worker đang có việc dùng `ACK` sau khi đọc đúng đầu vào. Nếu thiếu phụ thuộc, làm phần độc lập trước và theo dõi file điều phối mỗi 60 giây khi phiên còn hoạt động. [Quy ước `READY/ACK` của v0.3](./v03-backend-blockchain.md).

### Mốc 1 · Xác minh và liên kết

- Đăng ký người vay mới. Lưu điện thoại, nghề nghiệp, ngày sinh và kiểm tra sau khi đăng nhập lại.
- Chụp hai mặt thẻ mẫu, chụp lại được, trang kiểm tra giữ đúng tên và ngày sinh đã nhập, hiện số mẫu 12 chữ số bắt đầu bằng `04`.
- Chọn ngân hàng và điền số mẫu. Bấm quay lại ở màn đồng ý, kiểm tài khoản chưa liên kết. Đồng ý lại, kiểm đúng ngân hàng và bốn số cuối. Retry không tạo liên kết trùng. Backend có bản ghi consent và snapshot thuộc tài khoản vừa tạo.

### Mốc 2 · Từ điểm đến duyệt

- Với `VN01`, chỉ ra dữ liệu mẫu, phiên bản công thức và điểm tính được. Thay đổi một đầu vào trong ca kiểm soát, xác nhận điểm thành phần hoặc tổng điểm thay đổi đúng theo quy tắc.
- Nộp gói đạt ngưỡng từ iOS. Mở cùng mã hồ sơ trên Web, Admin xem PDF rồi duyệt, tài khoản ngân hàng được phân quyền xác nhận. iOS hiện **Chờ chấp nhận điều khoản** và hồ sơ tham chiếu đúng assessment ban đầu.
- Với `VN04` và `VN09`, xem lần lượt phản hồi dưới ngưỡng và thiếu dữ liệu theo fixture đã chốt. Gửi trực tiếp qua API để kiểm hai điều kiện vẫn được thực thi khi bỏ qua giao diện. Kiểm đúng vai trò, hai người dùng dùng cùng một kịch bản mà hồ sơ và điểm vẫn tách riêng.
- Nếu bật Stellar Testnet, dùng mã hồ sơ vừa demo để đối chiếu transaction và bằng chứng, sau đó xem quyết định duyệt trong lịch sử hồ sơ.

**Đầu vào cho Phase 4** là bảng `FHS-DEMO-0.2` đề xuất ở mục 5. **Đầu ra cuối** là một kịch bản trình bày lặp lại được trên iPhone và Web từ tài khoản đăng ký mới đến quyết định duyệt, có dữ liệu mẫu, điểm đã tính và trạng thái truy lại được.
