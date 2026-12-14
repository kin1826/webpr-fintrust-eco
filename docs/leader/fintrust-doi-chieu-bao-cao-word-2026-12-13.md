# Đối chiếu báo cáo Word với FinTrust hiện tại

Ngày đối chiếu 13/12/2026. Phạm vi gồm 11 chương, các bảng và hình trong bản Word được cung cấp, Git và worktree `develop` tại `dbc1531`, mã Web/iOS/API/Soroban, migration, dữ liệu mẫu, biên bản kiểm thử và truy vấn chỉ đọc Supabase demo. Các phần mới hơn HEAD được đánh giá theo mã đang có trong worktree. Các phần mô tả thị trường được đối chiếu với nguồn công khai. Bản Word gốc được dùng làm tài liệu đối chiếu.

## 1. Kết luận cần đưa vào bản báo cáo

- **Công thức**. Mục 5.1.4 ghi FTS bốn thành phần. MVP dùng **FinTrust Score 0–100**, gồm **70% điểm dòng tiền và 30% điểm khả năng trả nợ**. Bốn mức xếp loại trong mục 5.2.3 khớp. Giữ công thức bốn thành phần ở phần nghiên cứu nếu nhóm muốn tiếp tục phát triển. [Engine FTS](../../services/api/src/score-engine-v04.mjs), [Dải điểm Web](../../apps/web/src/utils/ftsFloor.ts)
- **Điều kiện**. Các đoạn dùng tỷ lệ nợ trên thu nhập để diễn giải quy tắc cần ghi rõ đây là chỉ số đề xuất. Rule `PROJECTED_OBLIGATION` cộng **nghĩa vụ hiện có theo tháng và kỳ trả đầu của khoản vay đề nghị**, rồi so trần **VND/tháng**. App và báo cáo nên hiển thị riêng hai số hạng. [Rule thực thi](../../blockchain/lending/src/eligibility.rs), [Dữ liệu đưa vào bảng Admin](../../services/api/src/admin-assessment-detail.mjs)
- **Kiến trúc**. Sửa mục 5.1.6 từ “cơ sở dữ liệu On-chain” thành Supabase/PostgreSQL **off-chain**. Sửa Hình 7.1 để phản ánh iOS người vay, Web tổ chức và Admin, nguồn ngân hàng mô phỏng, Backend, Soroban WASM cục bộ và nhánh bằng chứng Stellar Testnet. [Launcher demo](../../scripts/run-web-ios.sh), [ABI LendingRules](../../blockchain/lending/docs/ABI.md)
- **Luồng xét duyệt**. Luồng hiện tại gồm xét theo chính sách gói, một nhánh Admin xét ngoại lệ và yêu cầu người vay chấp nhận điều khoản trước giải ngân ở cả MANUAL và AUTO. Tra cứu bổ sung được khởi tạo ngay khi nộp hồ sơ policy. [Worker thẩm định](../../services/api/src/lending-review-worker.mjs), [Luồng nộp hồ sơ](../../services/api/src/applications-v02.mjs), [Điều khoản](../../services/api/src/lending-terms.mjs)
- **Dòng tiền và khóa**. Bản demo chuyển trạng thái và ghi biên nhận VND qua bộ mô phỏng ngân hàng. Backend ký bằng tài khoản Stellar của hệ thống. Mô tả ví riêng cho khách hàng, rút tiền, PayPal, ví crypto, VNeID, VietQR và thanh toán thật cần ghi là thiết kế tương lai nếu giữ. [Bộ mô phỏng ngân hàng](../../services/api/src/lending-bank-simulator.mjs), [Adapter bằng chứng](../../services/api/src/blockchain-adapter-v03.mjs)

## 2. Từ nguyên mẫu đầu tiên đến bản đang chạy

| Mốc | Những gì đã có |
| --- | --- |
| P0/P1 và full demo | Web tra cứu gói và tổ chức, bộ lọc và so sánh. SwiftUI cho người vay. Hai client dùng chung API. Các luồng vai trò mẫu, xem hồ sơ, phân công, quyết định và giải ngân mô phỏng. |
| v0.2, dữ liệu và quyền | Supabase Auth, PostgreSQL lưu bền, tách borrower, Admin, Owner, Manager và Staff. Hồ sơ/phạm vi được kiểm tra theo phiên và tổ chức. Phiên bản gói, công bố, phân công, hàng đợi thẩm định và PDF theo quyền. |
| v0.3, bằng chứng | Registry Soroban cho proof tiếp nhận, adapter mock/Testnet, hàng đợi giao dịch, đọc lại xác nhận và trạng thái hiển thị trên Web/iOS. |
| v0.4, người vay và FTS | Hồ sơ cá nhân, mô phỏng eKYC hai mặt, dữ liệu ngân hàng mẫu có đồng ý và thu hồi, tính FTS 0–100, thông tin thành phần và cảnh báo dưới sàn. |
| Lending demo | Wizard gói 5 bước, nhập quy tắc, gợi ý sàn, phiên bản chính sách, kiểm bằng Soroban local, ngoại lệ Admin, MANUAL/AUTO, điều khoản, giải ngân, lịch trả, thu kỳ, AutoPay, thông báo, đối soát và tất toán mô phỏng. Thêm dashboard, Excel, PDF đầu tiên/PDF bàn giao và giải thích AI. |
| Chạy chung bằng Supabase | `npm run demo:web-ios` mở Backend và Web dùng chung với iOS. Chế độ dữ liệu bền dùng Supabase demo. Nhánh `--temporary` dùng DB tạm. README phần đầu vẫn chứa luồng v0.1/API v1 và ví dụ 720/1.000, nên dùng đúng tài liệu khi trình bày bản v2. |
| Đăng ký tổ chức và email | Web có quy trình tạo tài khoản, OTP email, thông tin tổ chức, đại diện/tài liệu pháp lý, nộp hồ sơ và theo dõi. Admin duyệt để kích hoạt. Resend và email FinTrust có ba mẫu OTP, đã tiếp nhận, đã xác minh. Mẫu trạng thái dùng tên và thông tin tổ chức công khai phù hợp với nội dung thư. |
| Tra cứu và minh bạch | Khởi tạo yêu cầu khi nộp hồ sơ có policy, xét vòng 1 từ dữ liệu gốc, thêm vòng 2 nếu tra cứu có dữ liệu dùng được. Admin có tab tra cứu thủ công. iOS xử lý yêu cầu đồng ý/từ chối/thu hồi. Workflow Visualizer có Live, phát lại, lịch sử, Data Inspector, thu phóng và xuất PNG. |
| Hoàn thiện gần đây | Thống nhất tên FTS ở giao diện/mô hình v2 và migration. Trang chủ giữ Hero và Gói vay nổi bật, thêm máy tính vay, hệ sinh thái, công nghệ, iOS, đội ngũ, đối tác, FAQ và footer. Chủ mọi loại tổ chức đã xác minh dùng cùng trình sửa logo, ảnh bìa, mô tả, website và liên hệ, lưu Supabase. iOS kiểm tra cả 5 bước, có nút về đúng bản nháp, sửa từng bước và giữ dữ liệu trước khi xác nhận lại. |

Nguồn chính. [Lịch sử dự án trong README](../../README.md), [Kế hoạch lending demo](fintrust-lending-demo-plan.md), [API v2](../../services/api/src/v02-server.mjs), [Workflow Visualizer](fintrust-workflow-visualizer-checkpoint.md), [Trang chủ](../../apps/web/src/pages/public/HomePage.tsx), [Hồ sơ thương hiệu](../../services/api/src/organization-brand-v02.mjs), [Wizard iOS](../../apps/ios/FinTrust/Features/Applications/ApplicationFormView.swift)

## 3. Điều kiện và số liệu kỹ thuật dùng để trình bày

### 3.1. FTS và quy tắc Smart Contract

Trong mô hình `FTS-DEMO-5-V1`, dữ liệu đầu vào gồm thu nhập tháng, chi thiết yếu tháng, cờ có nợ, dư nợ và số tháng còn trả. Gọi `I` là thu nhập, `E` là chi thiết yếu, `P` là khoản trả tháng dùng để tính điểm. Với một nghĩa vụ gốc, `P = ceil(dư nợ / số tháng còn lại)`. Khi tổng hợp, hệ thống dùng tổng khoản trả dùng cho tính điểm của các khoản đã loại trùng. Các giá trị được tính theo số nguyên.

- Điểm dòng tiền = giới hạn trong 0–100 của `floor(200 × (I − E − P) / I)`.
- Điểm khả năng trả nợ = giới hạn trong 0–100 của `100 − floor(200 × P / I)`.
- FTS = làm tròn nửa lên của `0,70 × dòng tiền + 0,30 × khả năng trả nợ`. Mốc hiển thị là **85–100 Tốt, 70–84 Khá, 50–69 Trung bình, 0–49 Yếu**. Các mốc xếp loại là nhãn hiển thị. Tổ chức tự chốt điểm sàn cho mỗi phiên bản gói.
- Ví dụ nguồn mẫu thu nhập **18 triệu**, chi thiết yếu **7,5 triệu**, dư nợ **35 triệu** còn **14 tháng** cho **88 / 73**, gộp thành **84/100**. AI có thể gợi ý sàn cho tổ chức và viết diễn giải báo cáo. Công thức và kết quả contract có nguồn tính riêng.

[Engine FTS](../../services/api/src/score-engine-v04.mjs), [Vector và ví dụ](v04-bank-link-scoring-handoff.md), [Gợi ý sàn](../../services/api/src/lender-floor-v04.mjs), [Diễn giải AI](../../services/api/src/lending-assessment-ai.mjs)

| Quy tắc | Điều kiện đạt |
| --- | --- |
| `FTS_FLOOR` | FTS ≥ sàn của gói. |
| `CASH_FLOW`, `REPAYMENT_CAPACITY` | Điểm thành phần ≥ ngưỡng từng mục khi được bật. |
| `SAVINGS`, `RESERVE`, `INCOME_STABILITY` | Nếu policy bỏ trống, mục đó được bỏ qua. Nếu policy bật và nguồn thiếu điểm, contract trả lý do thiếu dữ liệu. Lookup có thể bổ sung điểm tiết kiệm/dự phòng theo nguồn mẫu. Snapshot hiện để ổn định thu nhập là `null`. |
| `PROJECTED_OBLIGATION` | Nghĩa vụ theo tháng trong snapshot cộng kỳ trả **đầu tiên** của khoản vay mới ≤ trần đã chốt. Số tiền dùng VND. Khoản trả tính FTS và nghĩa vụ theo tháng có thể là hai giá trị do nguồn cung cấp hai trường. |
| `ACTIVE_OVERDUE`, `LATE_HISTORY` | Số ngày đang quá hạn và số kỳ từng trễ ≤ trần tương ứng khi được bật. |
| `AMOUNT`, `TERM` | Nằm trong hai đầu mút của số tiền VND và kỳ hạn tháng đã chốt theo phiên bản. |

Một ngưỡng bị vi phạm đủ làm kết quả tự động `FAIL` và luồng chuyển hồ sơ cho Admin xử lý ngoại lệ. Thiếu dữ liệu bắt buộc và vi phạm ngưỡng là hai lý do khác nhau. Bảng Admin có thể ghi `DATA_REQUIRED` trong lý do xử lý. Gói mẫu policy hỗ trợ **1–120 tháng**, lãi năm **0–100%** tối đa hai chữ số thập phân, trả góp đều hoặc gốc đều. Đề nghị vay khóa phiên bản gói, chính sách và snapshot. Phiên bản đã công bố qua đồng bộ policy giúp kết quả có thể đối chiếu lại. Gửi lại cùng khóa và cùng dữ liệu trả về kết quả cũ. Luồng có khóa hồ sơ đang xử lý theo người vay.

[Quy tắc Soroban](../../blockchain/lending/src/eligibility.rs), [Chính sách gói](../../services/api/src/lending-policy-demo.mjs), [Lịch trả và làm tròn](../../services/api/src/lending-schedule-demo.mjs), [Worker xử lý kết quả](../../services/api/src/lending-review-worker.mjs)

### 3.2. Tra cứu, điều khoản và thu phí

- **Tự động**. Tạo yêu cầu ngay khi gửi hồ sơ có policy. Nguồn được chọn trong các tổ chức đang có khoản vay hiệu lực của người vay. **Thủ công**. Chỉ Admin có chức năng tạo yêu cầu đối với người đã phát sinh khoản vay và ngân hàng đang cho vay hiệu lực hoặc ngân hàng demo đã liên kết. Cổng Lender hiện chưa có thao tác tra cứu.
- **Quyền sử dụng**. Đồng ý liên kết ngân hàng mẫu có thời hạn **30 ngày**. Tra cứu bổ sung có tối đa **15 phút** và phạm vi cụ thể. Khi nhận dữ liệu dùng được, hệ thống loại trùng theo mã khoản nợ, lưu revision mới, tính lại FTS và có thể đánh giá vòng 2. Khi nguồn không đủ điều kiện, từ chối hoặc thiếu dữ liệu bổ sung, luồng ghi rõ trạng thái và dùng kết quả vòng gốc khi còn hợp lệ.
- **Giải ngân**. MANUAL theo xác nhận của vai trò có quyền tại tổ chức. AUTO yêu cầu chính sách có ủy quyền và vẫn phát hành điều khoản để người vay xác nhận trước khi giải ngân mô phỏng. Điều khoản demo có hiệu lực **7 ngày**. Payout dựa vào biên nhận của hệ thống mô phỏng ngân hàng. Các nhánh lỗi hoặc chưa rõ kết quả đi qua đối soát.
- **Doanh thu demo**. Hệ thống ghi hoa hồng **50 bps = 0,5%** từ giải ngân xác nhận, làm tròn đến VND. AutoPay có phí kích hoạt **19.000 đ** trong demo. Phí AutoPay là khoản riêng với số tiền gốc/lãi từng kỳ. Phí phần mềm định kỳ và mô hình phí cố định theo hồ sơ trong Word là phương án kinh doanh.

[Tra cứu và phạm vi](../../services/api/src/lending-lookup.mjs), [Hợp nhất dữ liệu](../../services/api/src/lending-lookup-financial.mjs), [Đồng ý liên kết](../../services/api/src/bank-link-v04.mjs), [Điều khoản](../../services/api/src/lending-terms.mjs), [Vòng đời khoản vay](../../services/api/src/lending-lifecycle.mjs), [Hoa hồng](../../services/api/src/lending-schedule-demo.mjs)

### 3.3. Số liệu Supabase và hồ sơ 2 triệu

Truy vấn chỉ đọc ngày 13/12/2026 ghi nhận **5 tổ chức ACTIVE** (2 ngân hàng, 3 công ty tài chính). Có **6 phiên bản gói đang công bố** tại **4 tổ chức đang nhận hồ sơ**. Khoảng quan sát gộp của các gói là **1 triệu–3 tỷ đồng**, **1–72 tháng**, **10–12%/năm**. Hai phiên bản công bố có policy demo đồng bộ trên **Soroban local**, cả hai là AUTO. Supabase lưu **6 hồ sơ**, **5 đã nộp**, **1 hồ sơ thuộc luồng lending policy mới**. Có **3 bản ghi proof Testnet CONFIRMED có tx hash** trong DB demo. Các số đếm mô tả dữ liệu của phiên demo tại thời điểm kiểm, không dùng làm số liệu kinh doanh.

| Khoản mục | Hồ sơ khớp bảng người dùng gửi |
| --- | ---: |
| Khoản vay, kỳ hạn và lãi | 2.000.000 đ, 6 tháng, 10%/năm, trả góp đều |
| FTS / dòng tiền / khả năng trả nợ | 84 / 88 / 73 |
| Dư nợ từ ngân hàng liên kết mô phỏng | 35.000.000 đ |
| Nghĩa vụ hiện có | 2.500.000 đ/tháng |
| Kỳ trả đầu của khoản vay mới | 343.123 đ |
| Tổng dự kiến / trần của phiên bản | 2.843.123 / 300.000 đ/tháng |
| Kết quả | `CONTRACT_FAIL` với đúng `PROJECTED_OBLIGATION`. Tra cứu `NO_ELIGIBLE_BANK`, một vòng xét và không có dữ liệu bổ sung. |
| Trạng thái cuối trong DB | `DISBURSED` qua luồng ngoại lệ. Chính sách AUTO, trạng thái ngân hàng đồng ý theo ủy quyền. Đây là giải ngân mô phỏng. |

Hồ sơ trên khác gói **Kiểm thử 15 hồ sơ** trong repo. Gói 15 ca dùng **1–50 triệu**, **6–24 tháng**, **12%**, trả gốc đều, FTS **84**, dòng tiền **88**, trả nợ **70**, trần **5 triệu/tháng**, quá hạn hiện tại **0 ngày**, lịch sử tối đa **1 kỳ**, AUTO sau khi chấp nhận điều khoản. Mười lăm dòng là ma trận dữ liệu thử đã đối chiếu công thức và WASM. Các ảnh Word như FTS **76/100** và hồ sơ **13 triệu** là ảnh của những ca riêng. [Ma trận 15 ca](../loan-assessment-remake/FINTRUST-15-HO-SO-DEMO.md)

### 3.4. Thông số email và kiểm thử

- **OTP tổ chức**. Resend đang được cấu hình với tên gửi **FinTrust Security** và địa chỉ **otp@fintrust.tvbang.io.vn**. Kiểm tra cấu hình cho thấy có secret đủ độ dài yêu cầu. Mã **6 số**, hết hạn **5 phút**, chờ **60 giây** trước khi gửi lại, tối đa **5 lần nhập sai mỗi mã**, có giới hạn theo chủ thể/IP và mã mới vô hiệu mã trước đó. Ba mẫu HTML/Text hiện có trong code. Hai thư trạng thái hiển thị tên, loại hình, mã doanh nghiệp, mã hồ sơ và ngày của tổ chức. OTP gửi ở bước xác minh email chỉ hiển thị địa chỉ xác thực và mã. Đây là điểm còn lệch nếu yêu cầu cả ba thư cùng ghi tên tổ chức. Kiểm thử kỹ thuật xác nhận cấu hình và luồng xử lý. Biên nhận của từng email thuộc log giao thư của nhà cung cấp. [OTP](../../services/api/src/email-otp.mjs), [Mẫu thư](../../services/api/src/email-templates.mjs)
- **Nghiệm thu**. Lần đối chiếu này Web **98/98** test và build đạt. API/PDF/Soroban local **10/10** test đạt. Bộ kiểm tra lookup gốc đang gọi hàm digest bằng chữ ký cũ nên dừng ở `Invalid lookup round proof input`. Bài kiểm tra đọc lại digest và hai vòng **đạt** bằng bản chạy tạm với tham số đúng trong lần đối chiếu này. Script gốc cần đồng bộ chữ ký trước khi dùng làm lệnh nghiệm thu. [Checker lookup](../../blockchain/lending/check-lookup.mjs), [Hàm digest hiện tại](../../services/api/src/lending-lookup-proof.mjs)
- **iOS và Live**. Lượt sửa wizard gần nhất đã qua 4 test logic và một test Simulator đủ 5 bước, quay lại hai cách rồi gửi thành công bằng dữ liệu preview. Workflow Visualizer đã có checkpoint test kỹ thuật. Phần người dùng nghiệm thu thao tác Live/phát lại trên phiên tự chạy vẫn được theo dõi tại checkpoint. [Test iOS](../../apps/ios/FinTrustUITests/FinTrustUITests.swift), [Checkpoint Live](fintrust-workflow-visualizer-checkpoint.md)

## 4. Ma trận đối chiếu đủ 11 chương

| Vị trí trong Word | Mức khớp | Nội dung cần giữ hoặc cập nhật |
| --- | --- | --- |
| Chương 1, giới thiệu | Khớp | Giữ tên và vai trò trung gian công nghệ. Chuẩn hóa tên chỉ số thành **FinTrust Score (FTS)**, mô tả tiếng Việt là điểm sức khỏe tài chính. |
| Chương 2, thị trường | Nguồn ngoài repo | Giữ mốc và nguồn riêng cho số liệu thị trường. Chuỗi Findex đang nối hai định nghĩa vay chính thức khác nhau. Xem mục 5. |
| Chương 3, giải pháp | Khớp một phần | Danh mục, bộ lọc, so sánh, FTS, nguồn ngân hàng mô phỏng và báo cáo thẩm định đã có. Hộ chiếu tổng hợp mọi nguồn ngân hàng, ví điện tử và PayPal là hướng phát triển. Đổi chủ thể ở mục 3.2 từ “Stellar đánh giá/kết nối dữ liệu” sang FinTrust Backend. |
| Chương 4, Stellar | Khớp một phần | Kiến trúc off-chain/on-chain, ref/digest có salt, quyền signer và phiên bản policy phù hợp về định hướng. Demo hiện dùng WASM local cho rule và adapter riêng cho Testnet proof. Cập nhật nơi so sánh FTS ở mục 4.2.2, cách tính trần VND, phân biệt proof tiếp nhận/lookup/giải ngân/quá hạn và dữ liệu gốc. Chỉ số phí XLM theo hồ sơ chưa có bảng theo dõi vận hành đã kiểm chứng. |
| Chương 5, người vay | Khớp phần giao diện, lệch công thức và thuật ngữ | Luồng chính là iOS, Web công khai để tìm/so sánh. eKYC/liveness và tài khoản ngân hàng là giả lập. Giữ 5 bước, bổ sung bản nháp, quay lại, xác nhận dữ liệu, các điều kiện xem trước và hai vòng tra cứu. Mục 5.1.4 sửa công thức, mục 5.1.5 sửa “rút tiền” thành theo dõi biên nhận vào tài khoản đã chọn, mục 5.1.6 sửa lưu trữ sang off-chain. |
| Chương 5, tổ chức | Khớp một phần | Tổ chức đăng ký bằng Web, email OTP, hồ sơ đại diện/pháp lý do Admin xét duyệt. Tích hợp xác minh nguồn vốn/tài khoản với bên ngoài là định hướng. Giữ wizard gói 5 bước và ủy quyền AUTO. Phân biệt “tạo gói vay” với “duyệt hồ sơ vay”. Thêm nhánh Admin ngoại lệ, quyền nhân sự, cùng editor thương hiệu cho mọi loại chủ, và bước xác nhận điều khoản trước giải ngân. |
| Chương 6, người dùng và custody | Khớp mục 6.4, mâu thuẫn mục 4.3.1 | Người vay và tổ chức dùng giao diện Web2/iOS. Mã hiện chỉ dùng khóa tài khoản **hệ thống** để ký proof. Mục 4.3.1 viết FinTrust giữ khóa tài khoản Stellar cấp cho từng người dùng, cần đồng bộ với mô tả mục 6.4. |
| Chương 7, kiến trúc | Cần sửa hình và ranh giới | Hình 7.1 đang vẽ cả hai bên dùng App, eKYC VNeID/Passport, PayPal, crypto, VietQR và indexer sự kiện. Gắn nhãn sơ đồ tương lai hoặc vẽ lại sơ đồ MVP. Backend cục bộ nhận kết quả WASM và lưu DB. Với proof Testnet, worker gửi, truy vấn và đọc lại xác nhận. Giấy tờ và tài chính ở off-chain. Tách hash nội dung, fingerprint quyết định và tx hash. |
| Chương 8, lợi thế | Khớp định vị, cần giới hạn tuyên bố | Quy tắc theo phiên bản và bằng chứng cho sự kiện được hỗ trợ là lợi thế thiết kế. “Hộ chiếu tài chính” đa nguồn toàn diện, giảm chi phí và cải thiện tỷ lệ duyệt cần dữ liệu đánh giá. So sánh MoMo/Trusting Social là bối cảnh thị trường. |
| Chương 9, bảo mật | Khớp một phần | Có Supabase Auth, OTP HMAC, phân quyền theo API, audit, tài liệu pháp lý tải theo quyền, đồng ý, idempotency, ref/digest và lưu off-chain. Cụm “mã hóa toàn bộ, giám sát bất thường, MFA quản lý khóa” nên tách thành biện pháp dự kiến hoặc ghi rõ bằng chứng triển khai. Trách nhiệm pháp lý cần hợp đồng và thẩm định chuyên môn. |
| Chương 10, vận hành | Khớp vai trò, thiếu phần đã làm | B2B2C và FinTrust là nền tảng kỹ thuật phù hợp. Ghi thêm hoa hồng 0,5% và AutoPay 19.000 đ là số của demo. Phí định kỳ và hợp tác BIDV/MB/FE CREDIT/HD SAISON/VNeID/NAPAS là đề xuất. Các tên ngân hàng trong nguồn mẫu không chứng minh hợp tác. |
| Chương 11, lộ trình | Báo cáo đang mô tả thiếu mức hoàn thành | MVP đã đi qua Web + iOS + API + DB bền, lifecycle mô phỏng, điều kiện, proof, report, lookup, live workflow và editor tổ chức. Bản đa ngôn ngữ, eKYC hộ chiếu/cư trú, tích hợp thanh toán thật và vay thế chấp giữ ở lộ trình. Bảng phần trăm phân công là thông tin của nhóm. |

Nguồn kỹ thuật. [Phạm vi dữ liệu proof](../loan-assessment-remake/BLOCKCHAIN_AUDIT_988c492.md), [Proof intake, lifecycle và readback](../../services/api/src/blockchain-proof-v03.mjs), [Proof từng vòng](../../services/api/src/lending-lookup-proof.mjs), [Luồng tài khoản tổ chức](../../services/api/src/lender-onboarding.mjs), [Quyền đọc hồ sơ](../../services/api/src/application-access-v02.mjs), [Doanh thu demo](../../supabase/migrations/202612110002_lending_revenue.sql)

### 4.1. Ảnh cần cập nhật hoặc che thông tin

- Hình **5.22** có điểm của một hồ sơ ảnh chụp và nhãn model cũ `FHS-DEMO-5-V1`. Chụp lại nhãn `FTS-DEMO-5-V1`, dùng ca đã biết trước các số thành phần nếu muốn minh họa công thức.
- Hình **5.24–5.25** hiển thị địa chỉ email và mã OTP, trong đó ảnh thư có nhãn bản xem thử. Che email/mã, hoặc chụp phiên demo với dữ liệu được chuẩn bị cho báo cáo. Ảnh xem thử minh họa mẫu thư. Các hình tài khoản, căn cước và hồ sơ tổ chức còn có số giấy tờ, số điện thoại, tham chiếu và tài liệu, nên che trước khi phát hành.
- Sau Hình **5.19–5.21** có dòng dấu hai chấm rời. Trong **5.2.3**, chuẩn hóa “số kỳ trả hạn lịch sử” thành “số kỳ từng trả trễ”, “tạo khoản vay” thành “tạo gói vay” trong phần cấu hình sản phẩm.
- Hình **7.1** nên có nhãn “kiến trúc MVP hiện tại” hoặc “kiến trúc mục tiêu”. Khi vẽ MVP, thể hiện rõ hai nhánh Soroban local và Stellar proof, đồng thời đặt dữ liệu nguồn và biên nhận mô phỏng ở off-chain.

## 5. Số liệu thị trường và phạm vi sandbox

| Số trong Word | Kết quả đối chiếu |
| --- | --- |
| Findex Việt Nam 2024, **43,2%** từng vay, **33,6%** vay gia đình/bạn bè, **7,7%** từ tổ chức tài chính, **69,9%** có tài khoản tại tổ chức tài chính | Các số phù hợp theo từng định nghĩa. Riêng chuỗi **19,5% → 21,7% → 10,5% → 7,7%** nối hai chỉ tiêu khác nhau. Với chuỗi chỉ tiêu vay chính thức có phạm vi theo Findex, mốc 2024 là **8,1%**. Giữ **7,7%** nếu đang nói riêng tổ chức tài chính. Nêu định nghĩa và thay đổi về phạm vi mobile money giữa các đợt. [World Bank, bộ dữ liệu gốc](https://www.worldbank.org/en/publication/globalfindex/download-data), [World Bank, bảng Việt Nam](https://thedocs.worldbank.org/en/doc/be6615202d1f08a25855c8ac2d615122-0050012025/related/Little-Data-Book-2025-Web.pdf#page=165), [Chuỗi chỉ tiêu trích từ Findex](https://www.finobservatory.org/inclusion/VNM) |
| **740 tỷ USD**, **145% GDP** cuối 2025 và tín dụng tăng khoảng **19%** | Khớp mức xấp xỉ trong OECD. Dùng “khoảng 19%” nếu dẫn Economic Outlook. [OECD Capital Market Review 2026](https://www.oecd.org/en/publications/oecd-capital-market-review-of-viet-nam-2026_7a3aeb01-en/full-report/strengthening-viet-nam-s-growth-model-through-capital-market-development_c3945521.html), [OECD Economic Outlook](https://www.oecd.org/en/publications/oecd-economic-outlook-volume-2026-issue-2_7d1b78b8-en/full-report/viet-nam_e1818c9a.html) |
| **15,8 triệu tỷ**, tăng **19%**, Big5 **56,3%** | Khớp bài tổng hợp cuối 2025 cho **30 ngân hàng**, với phạm vi loại trừ ghi trong nguồn. [VietnamNet](https://vietnamnet.vn/thi-phan-cho-vay-don-ve-5-ong-lon-du-no-ngan-hang-lap-ky-luc-moi-2491761.html) |
| **185.000 tỷ**, **13,37%**, gần **134.000 tỷ**, trên **51.000 tỷ**, **4,62 triệu tỷ** tại 8/2026 | Khớp theo phạm vi cho vay phục vụ đời sống và tín dụng thẻ trong nguồn. Ghi rõ 4,62 triệu tỷ là toàn hệ thống, còn nhóm công ty tài chính là khoảng 185.000 tỷ. [Báo Chính phủ](https://baochinhphu.vn/tai-chinh-tieu-dung-chuyen-tu-mo-rong-sang-tiep-can-co-trach-nhiem-cao-102261002115856544.htm) |
| Nợ xấu **5,9%** tháng 9/2023, **5,3%** tháng 3/2025, **2,3%** năm 2022 | Khớp số liệu nợ xấu **nội bảng** trong IMF Article IV 2025. [IMF, trang 16 của PDF](https://www.imf.org/-/media/files/publications/cr/2025/english/1vnmea2025001-source-pdf.pdf#page=16) |
| Sandbox **tối đa 2 năm** | Đúng với thời gian thử nghiệm ban đầu kể từ khi được cấp giấy chứng nhận. Có cơ chế gia hạn theo quy định. Nên cập nhật trích dẫn văn bản hợp nhất đã ghi nhận Nghị định **382/2026/NĐ-CP** sửa đổi **94/2025/NĐ-CP** và giữ mô tả ở mức “dự kiến nghiên cứu tham gia”. [Nghị định gốc](https://vanban.chinhphu.vn/?classid=1&docid=213519&pageid=27160&typegroupid=4), [Văn bản hợp nhất](https://itpc.hochiminhcity.gov.vn/documents/20182/42082/119-vbhn-nhnn.signed.pdf/be3dbc14-b98e-4600-96f8-70451b0a138b) |

## 6. Đoạn có thể dùng thay cho phần MVP trong Word

> FinTrust hiện vận hành bản demo gồm Web công khai, Cổng Tổ chức, Cổng Admin và ứng dụng iOS cho người vay. iOS hỗ trợ xác minh căn cước và liên kết ngân hàng mô phỏng, lập hồ sơ vay năm bước, theo dõi kết quả, chấp nhận điều khoản và theo dõi giải ngân, trả nợ mô phỏng. FinTrust Score của MVP được tính trên thang 100 từ điểm dòng tiền và khả năng trả nợ. Tổ chức công bố gói vay cùng phiên bản chính sách. Backend lưu dữ liệu gốc trong Supabase/PostgreSQL, đóng băng snapshot và dùng Soroban WASM cục bộ để kiểm tra quy tắc của phiên bản đã chốt. Khi được cấu hình, hệ thống ghi bằng chứng nghiệp vụ chọn lọc lên Stellar Testnet. Hồ sơ không đạt điều kiện tự động được chuyển cho Admin xử lý ngoại lệ. Tra cứu bổ sung chỉ thực hiện trong phạm vi nguồn đủ điều kiện và sự đồng ý của người vay.
