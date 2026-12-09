# FinTrust · Giao việc liên kết ngân hàng mẫu, tính điểm và điểm sàn

## 1. Phạm vi và kết quả demo

**Người vay trên iOS:** Đã xác minh căn cước → Liên kết ngân hàng → Chọn ngân hàng → Nhập số tài khoản mẫu → Kiểm tra thông tin → Bấm Liên kết → Hiện quyền truy cập → Đồng ý → Đã liên kết và có dữ liệu mẫu → Bấm **Tính điểm** → Hiện kết quả trên thang 100.

**Ngân hàng trên Web:** Khi đăng ký đối tác có thể đọc hướng dẫn về điểm. Khi tạo phiên bản gói vay, nhập thông số, lấy **gợi ý điểm sàn** từ API AI, xem lý do, sửa và xác nhận trước khi công bố. Backend dùng ngưỡng đã chốt của phiên bản gói để kiểm tra hồ sơ. Quyền duyệt khoản vay vẫn theo luồng hiện có.

**Baseline trước khi gửi prompt:** Leader lấy `develop` chứa commit tích hợp v0.4 `6141116` và bản sửa xác minh lại đã qua Simulator. Các worker giữ lại thay đổi riêng trong worktree và ghi commit đầu vào trong `mes.md`.

## 2. Quy trình iOS dựa trên app Việt Nam

MoMo minh họa luồng chọn ngân hàng, nhập thông tin, xác thực và chọn tài khoản. Luồng BIDV iBank minh họa việc người dùng cấp quyền trên bề mặt xác thực của ngân hàng trước khi đối tác dùng token đọc dữ liệu. FinTrust lấy thứ tự chọn, kiểm tra và cấp quyền làm tham chiếu, áp dụng trên giao diện FinTrust. [Hướng dẫn MoMo và Sacombank](https://www.momo.vn/hoi-dap/cach-lien-ket-momo-voi-tai-khoan-ngan-hang-sai-gon-thuong-tin-sacombank), [luồng xác thực BIDV iBank](https://openapi.bidv.com.vn/devportal/sites/devportal.openapi.bidv.com.vn/files/2025-08/Usecase%20G%C3%B3i%20V%E1%BA%A5n%20tin%20th%C3%B4ng%20tin%20t%C3%A0i%20kho%E1%BA%A3n%20doanh%20nghi%E1%BB%87p%20-%20K%E1%BA%BFt%20n%E1%BB%91i%20BIDV%20iBank.pdf#page=1).

| Thứ tự | Giao diện và hành vi |
| --- | --- |
| **1 · Chọn ngân hàng** | Từ Tài khoản hoặc Sức khỏe tài chính, bấm **Liên kết ngân hàng**. Hiện danh sách có ô tìm, thẻ tên ngân hàng và nhãn **Mô phỏng**. Ưu tiên BIDV, OCB và VPBank. |
| **2 · Nhập tài khoản** | Nhập **số tài khoản mẫu** bằng bàn phím số. Có nút điền số mẫu để dễ demo. Hiện tên chủ tài khoản lấy từ hồ sơ FinTrust ở dạng chỉ đọc nếu hữu ích. Không thu mật khẩu ngân hàng, OTP, số thẻ hoặc CVV. |
| **3 · Kiểm tra** | Bấm **Liên kết**. Màn hiện **Đang kiểm tra tài khoản** trong lúc gọi API chuẩn bị liên kết, có lỗi rõ nếu ngân hàng và số mẫu không khớp. API trả phiên tạm và số đã che. Chưa ghi consent, chưa gắn dữ liệu tài chính. |
| **4 · Đọc và chấp thuận** | Hiện tên ngân hàng, bốn số cuối, năm nhóm dữ liệu sẽ sử dụng, mục đích tính điểm, thời hạn, người được xem và cách hủy. Có **Quay lại** và **Đồng ý và liên kết**. Lựa chọn đồng ý do người dùng thao tác rõ ràng. |
| **5 · Hoàn tất liên kết** | Hiện **Đang liên kết** trong lúc Backend ghi consent, liên kết và snapshot mẫu. Chỉ báo **Đã liên kết mô phỏng** khi API xác nhận. Cho xem bốn số cuối và **Tính điểm sức khỏe tài chính**. |
| **6 · Tính và hiện điểm** | Khi bấm **Tính điểm**, gọi Backend đúng một lần cho thao tác đang chạy. Khi có kết quả, số chạy lên tới điểm trả về rồi dừng trong khoảng 500–700 ms. Reduce Motion hiện kết quả ngay. VoiceOver đọc kết quả cuối. Nếu dữ liệu thiếu hoặc dịch vụ lỗi, báo đúng lý do và cho thử lại khi phù hợp. |

**Vì sao chọn ba ngân hàng:** BIDV có tài liệu Open API về vấn tin tài khoản qua iBank. OCB có cổng tích hợp cho đối tác. VPBank công bố các nhóm API liên kết ví và chia sẻ số dư theo phạm vi. Ba tên này dùng để minh họa danh mục demo. Khi cần kết nối thật, xác minh riêng sản phẩm dành cho khách hàng cá nhân, quyền đối tác và các trường được trả. [BIDV Open API](https://openapi.bidv.com.vn/devportal/sites/devportal.openapi.bidv.com.vn/files/2025-08/Usecase%20G%C3%B3i%20V%E1%BA%A5n%20tin%20th%C3%B4ng%20tin%20t%C3%A0i%20kho%E1%BA%A3n%20doanh%20nghi%E1%BB%87p%20-%20K%E1%BA%BFt%20n%E1%BB%91i%20BIDV%20iBank.pdf#page=1), [OCB Developer Portal](https://developer.api.ocb.com.vn/corporate/en), [VPBank Open API](https://www.vpbank.com.vn/tin-tuc/tin-vpbank/2025/open-api-nen-tang-mo-cho-moi-tich-hop-thong-minh).

## 3. Backend, Supabase và điểm

- **Dữ liệu Supabase.** Tái dùng `fintrust.synthetic_financial_scenarios` và 10 mã `VN01`–`VN10`. Thêm ngày/phiên bản nguồn và hai trường cần cho phép tính nếu schema hiện chưa có: `hasDebt`, `remainingDebtMonths`. Năm trường chuẩn là `monthlyEssentialExpenseVnd`, `hasDebt`, `outstandingDebtVnd`, `remainingDebtMonths`, `monthlyIncomeVnd`. Seed có trường hợp đủ dữ liệu, không nợ và thiếu dữ liệu. Lưu số tiền bằng số nguyên VND. Ca không nợ có dư nợ và kỳ hạn bằng 0. Ca có nợ cần dư nợ dương và kỳ hạn còn lại dương. `null` biểu thị chưa biết.
- **Danh mục demo.** Có bảng ánh xạ ngân hàng + số tài khoản mẫu đến `(scenarioCode, datasetVersion)`. Bộ demo luôn có ít nhất một ca tốt, một ca điểm thấp và một ca thiếu dữ liệu. Mã tài khoản thử được liệt kê trong hướng dẫn/demo picker. Số là chuỗi để giữ số 0 đầu. Bản ghi liên kết chỉ lưu mã tham chiếu và số đã che. Mỗi người vay nhận snapshot riêng khi chấp thuận. Thử lại hoặc liên kết lại cùng tài khoản mẫu dùng cùng kịch bản, không bốc dữ liệu mới. Thay phiên bản seed chỉ áp dụng theo quy tắc đồng bộ đã ghi trong hợp đồng; giữ snapshot và hồ sơ lịch sử.
- **Đưa dữ liệu lên Supabase demo.** Backend chạy migration và seed cục bộ, kiểm số dòng và quyền runtime, rồi áp dụng migration và đúng seed của đợt này lên dự án Supabase demo đã cấu hình. Xác nhận project ref trước khi ghi, dùng migration tiến và upsert có thể chạy lại. Kiểm trên dự án đích đủ 10 mã, đủ ánh xạ và tài khoản runtime đọc được. Ghi project ref, migration, số dòng và kiểm tra đã chạy kèm commit. Nếu thiếu quyền dự án, bàn giao lệnh và lỗi cụ thể qua `mes.md`. [Hướng dẫn migration Supabase](https://supabase.com/docs/guides/deployment/database-migrations).
- **API v2 dự kiến.** Backend chốt DTO và mã lỗi cho `GET /borrower/banks`, `POST /borrower/bank-link/sessions`, `POST /borrower/bank-link/sessions/{id}/confirm`, `GET /borrower/score`, `POST /borrower/score/calculate` và thao tác hủy liên kết. Phiên tạm gắn với người vay và có hạn. Xác nhận ràng buộc đúng phiên và `consentPolicyVersion`. Chốt thời hạn consent theo policy demo. Server kiểm CCCD đã xác minh, quyền sở hữu, consent và chống ghi trùng. Giao dịch xác nhận tạo consent, liên kết và snapshot cùng nhau. Sau đó `GET .../score` trả `PENDING` hay trạng thái tương ứng cho đến khi người dùng bấm tính. Retry bám snapshot/model, không tạo điểm trùng. Khi hủy liên kết hoặc hết consent, chặn tính điểm mới từ nguồn đó, giữ lịch sử hồ sơ đã nộp.
- **Công thức `FHS-DEMO-5-V1` để worker có thể bắt đầu.** Với thu nhập dương và dữ liệu đủ, ước tính `trảNợTháng = ceil(dưNợ / sốThángCònLại)` khi có nợ, còn không nợ thì bằng 0. Tính `điểmDòngTiền = clamp(floor((thuNhập − chiThiếtYếu − trảNợTháng) × 200 / thuNhập), 0, 100)` và `điểmNợ = clamp(100 − floor(trảNợTháng × 200 / thuNhập), 0, 100)`. Điểm cuối làm tròn nửa lên từ `0,7 × điểmDòngTiền + 0,3 × điểmNợ`. Ví dụ thu nhập 18 triệu, thiết yếu 7,5 triệu, nợ 35 triệu còn 14 tháng cho **84/100**. Thiếu trường cần thiết hoặc thu nhập bằng 0 trả `INSUFFICIENT_DATA`. Bảng này chỉ dùng cho dữ liệu mô phỏng. Blockchain và Backend dùng cùng vector biên và quy tắc làm tròn.
- **Vai trò Smart Contract.** Tách phép tính điểm khỏi contract bằng chứng v0.3. Backend kiểm nguồn và chuẩn hóa năm trường trước khi gọi hàm Soroban. Dùng trình chạy local hoặc mô phỏng Testnet với đúng dữ liệu tổng hợp. Khi thống nhất ABI, chốt mode, timeout và trường `engineSource`. Nếu demo có đường tính local khi RPC không dùng được, phân biệt rõ engine và kiểm kết quả trùng bộ vector. Không đưa họ tên, CCCD, thông tin tài khoản hoặc dữ liệu tài chính thật lên mạng công khai. Việc mô phỏng gọi contract và việc có transaction hash là hai bằng chứng khác nhau.
- **Hiển thị và điều kiện gói.** Mốc demo **85–100 Tốt, 70–84 Khá, 50–69 Trung bình, 0–49 Xấu** dùng cho UI. Không có điểm hiển thị **Chưa đủ dữ liệu** hoặc **Chưa tính điểm** tùy trạng thái. `minFhs` do đối tác xác nhận theo phiên bản gói, dùng để so sánh khi nộp. Gói cũ để `null` giữ điều kiện hiện có.
- **API AI của đối tác.** Backend nhận tên và loại gói nếu có, hạn mức, kỳ hạn, lãi suất, phương thức trả nợ và điều kiện do đối tác khai. API trả `suggestedMinFhs` nguyên 0–100, lý do ngắn và `source`. Gọi nhà cung cấp từ server, cấu hình qua môi trường và kiểm schema đầu ra. Demo chưa có key có thể trả gợi ý theo quy tắc với nhãn **Gợi ý mô phỏng**, hoặc cho đối tác nhập tay khi lỗi. Chỉ gửi thông tin gói. Web cho sửa ngưỡng, bắt buộc thao tác xác nhận để lưu vào phiên bản trước khi công bố. Khi đầu vào gói đổi, báo gợi ý cũ và yêu cầu xác nhận lại trước khi dùng.

## 4. Điều phối và các lần Bằng test

| Đợt | Worker đang làm | Phụ thuộc và bàn giao |
| --- | --- | --- |
| **1 · Liên kết và dữ liệu** | Backend + iOS. Blockchain chuẩn bị ABI và vector trong phiên thứ ba. | Backend phát `READY BANK-LINK-API` sớm để iOS nối. Sau đó phát `READY SUPABASE-DEMO` với dữ liệu đã kiểm trên đích. iOS phát `READY BANK-LINK-IOS` khi đã chạy với Backend. **Mốc test 1** sau khi hai bên tích hợp. |
| **2 · Tính điểm** | Backend + iOS + Blockchain. | Blockchain phát `READY SCORE-ABI`. Backend xác minh vector, ghi `ACK`, nối phép tính với snapshot và phát `READY SCORE-API`. iOS có thể làm UI trạng thái và animation trước rồi nối API. Blockchain bàn giao commit, mode và bằng chứng chạy để nhường phiên cho Web. |
| **3 · Điểm sàn đối tác** | Backend + Web, iOS hoàn tất hiển thị kết quả đủ/chưa đủ ngưỡng. | Backend phát `READY LENDER-FLOOR-API` với mẫu gợi ý và lỗi. Web làm hướng dẫn, form và nút AI, sau đó nối API. **Mốc test 2** sau khi toàn luồng tích hợp. |

Leader duy trì tối đa ba worker cùng lúc. Dùng `mes.md` theo quy ước hiện có. Mỗi `READY` kèm commit, phiên bản hợp đồng, bằng chứng và báo cáo. Phiên nhận xác minh đầu vào và ghi `ACK`. Khi chờ, làm phần độc lập trước và kiểm `mes.md` mỗi 60 giây nếu phiên còn hoạt động. Worker không yêu cầu Bằng dừng thử từng phase. Leader gộp và chuẩn bị bản iOS/Web cùng môi trường trước từng mốc.

1. **Mốc 1 · Liên kết và Supabase.** Tài khoản đã xác minh, chọn BIDV hoặc ngân hàng mẫu khác, thử nhập sai, nhập đúng rồi quay lại ở màn quyền. Xác nhận lần sau, thấy tên ngân hàng và bốn số cuối, đăng nhập lại vẫn còn. Backend chứng minh có đúng snapshot mẫu của người vay trên Supabase demo và chưa có điểm mới khi người dùng chưa bấm tính.
2. **Mốc 2 · Điểm và gói vay.** Bấm tính điểm, thấy số chạy rồi dừng đúng kết quả đã lưu. Kiểm ca điểm thấp, dữ liệu thiếu và Reduce Motion. Trên Web, thử gợi ý điểm sàn, sửa rồi công bố gói. Cho một hồ sơ đạt và một hồ sơ dưới ngưỡng thử nộp. Đối chiếu cùng phiên bản gói, assessment và kết quả duyệt qua Web/iOS. Báo rõ điểm chạy ở engine nào và gợi ý điểm sàn lấy từ AI hay demo fallback.

## 5. Prompt để gửi từng AI

### Backend · Gửi ở đợt 1, tiếp tục tới đợt 3

```text
CODEX(BACKEND)
Triển khai Backend cho liên kết ngân hàng mẫu, FHS và điểm sàn FinTrust. Đọc AGENTS.md, docs/leader/v04-bank-link-scoring-handoff.md và hợp đồng v2. Sở hữu services/api/, supabase/, packages/contracts/v0.2/ và script vận hành Backend liên quan.

Đầu tiên công bố BANK-LINK-API gồm danh mục, phiên kiểm tra tài khoản, xác nhận consent, số đã che, trạng thái, hủy và lỗi. Ghi READY vào mes.md để iOS nối. Tái dùng 10 kịch bản VN01–VN10, bổ sung năm trường chuẩn và ánh xạ ngân hàng/tài khoản mẫu. Ghi consent, liên kết và snapshot theo một giao dịch khi người vay đồng ý. Mặc định không tính điểm lúc liên kết. Chạy migration/seed trên local rồi áp đúng migration và seed lên Supabase demo đã xác nhận, ghi READY SUPABASE-DEMO kèm bằng chứng. Giữ quyền DB tối thiểu và cô lập dữ liệu từng người vay.

Khi Blockchain gửi SCORE-ABI, xác minh vector, nối phép tính vào POST calculate và lưu kết quả theo snapshot/model. GET score chỉ đọc. Công bố SCORE-API và nguồn engine. Khi chờ, triển khai phần độc lập như dữ liệu, cache và DTO.

Tiếp theo làm API gợi ý điểm sàn cho người có quyền của đối tác, gửi thông tin gói đến nhà cung cấp AI qua server và kiểm kết quả 0–100. Có đường nhập tay và ghi nhãn rõ nếu dùng fallback demo. Lưu minFhs theo phiên bản gói đã chốt và kiểm ngưỡng khi nộp với điểm/snapshot đúng người vay. Phát READY LENDER-FLOOR-API. Bàn giao commit, migration/seed, DTO và ca demo đạt, dưới sàn, thiếu dữ liệu, hủy, retry/ghi trùng. Chỉ dừng để Bằng test tại mốc chung.
```

### iOS · Gửi cùng Backend

```text
IOS
Triển khai liên kết ngân hàng mẫu và hiển thị FHS trong apps/ios/. Đọc AGENTS.md và docs/leader/v04-bank-link-scoring-handoff.md. Giữ luồng xác minh căn cước đã qua nghiệm thu.

Làm chọn/tìm ngân hàng, nhập số tài khoản mẫu và màn kiểm tra. Trình tự bắt buộc: bấm Liên kết → loader kiểm tra → màn đọc quyền → bấm Đồng ý và liên kết → loader liên kết → thành công. Cho quay lại hoặc hủy, hiện lỗi số mẫu sai, giữ ngữ cảnh khi retry. Danh mục lấy từ Backend, thể hiện rõ Mô phỏng. Cho điền số tài khoản mẫu bằng một lần chạm. Không có trường OTP, CVV hoặc mật khẩu ngân hàng.

Sau liên kết, hiển thị tên và số đã che, nút Tính điểm sức khỏe tài chính. Khi bấm, gọi API và chạy số tới kết quả server trong khoảng 500–700 ms. Reduce Motion hiện ngay, VoiceOver đọc kết quả cuối. Hiện Tốt/Khá/Trung bình/Xấu theo nhãn demo, xử lý thiếu dữ liệu, lỗi và đã tính trước đó. Cho người vay thấy lý do chưa đạt điểm sàn gói ở luồng nộp nếu có.

Làm UI độc lập trước, nhận READY BANK-LINK-API và SCORE-API qua mes.md rồi kiểm hợp đồng, ACK và nối. Phát READY BANK-LINK-IOS và bàn giao demo cả đường chính, quay lại ở consent, retry và đọc lại sau đăng nhập. Chỉ dừng ở mốc test chung.
```

### Blockchain · Gửi ở đợt 1, bàn giao trong đợt 2

```text
CODEX(BLOCKCHAIN)
Thiết kế và làm hàm tính điểm mô phỏng Soroban cho FinTrust theo docs/leader/v04-bank-link-scoring-handoff.md. Đọc AGENTS.md. Sở hữu blockchain/. Công bố sớm ABI và các vector FHS-DEMO-5-V1, ghi READY SCORE-ABI vào mes.md kèm commit để Backend nối. Tính từ năm trường đã chuẩn hóa theo công thức trong kế hoạch, quy ước số nguyên và xử lý biên rõ ràng. Giữ hợp đồng bằng chứng v0.3 hoạt động. Bàn giao cách chạy local hoặc Testnet simulation chỉ với dữ liệu tổng hợp, kết quả vector và cách xác định nguồn engine. Xác minh với Backend cùng bộ vector. Chỉ báo có transaction nếu thật sự đã gửi và xác nhận. Kết thúc bàn giao khi Backend nhận đủ ABI/cách chạy để nhường phiên cho Web.
```

### Web · Gửi khi mở đợt 3

Worktree riêng cho việc này là `../fintrust-worktree-web-lender-floor`, nhánh `feat/v04-web-lender-floor`. Baseline Web có hợp đồng của Backend và bản sửa căn cước. Dùng API demo `http://127.0.0.1:4424/api/v2/` và tài khoản đối tác cục bộ do Backend bàn giao trong `../fintrust-coordination/mes.md`. `DEMO_FALLBACK` hiển thị là **Gợi ý mô phỏng**. Có thể chạy Web với `VITE_FINTRUST_AUTH_MODE=api FINTRUST_V2_API_TARGET=http://127.0.0.1:4424 npm run dev -w @fintrust/web -- --host 127.0.0.1 --port 5174 --strictPort` để không đụng bản demo cổng 5173.

```text
WEB
Triển khai giao diện điểm sàn trong apps/web/ ở worktree ../fintrust-worktree-web-lender-floor, nhánh feat/v04-web-lender-floor. Đọc AGENTS.md và docs/leader/v04-bank-link-scoring-handoff.md. Thêm hướng dẫn ngắn về cách điểm người vay được tính và cách đối tác đặt điểm sàn khi đăng ký. Trong form phiên bản gói vay v2, thêm nút Gợi ý điểm sàn, hiển thị đề xuất, lý do và nguồn. Hỗ trợ chờ, lỗi, nhập tay, sửa đề xuất và xác nhận trước khi lưu/công bố. Nếu chỉnh thông số gói sau khi đã nhận gợi ý, đánh dấu gợi ý cũ và yêu cầu xem lại. Gói đã công bố hiển thị minFhs, gói không có ngưỡng hiển thị trạng thái phù hợp.

Nhận READY LENDER-FLOOR-API qua mes.md, kiểm DTO, ghi ACK rồi tích hợp. Chỉ gọi Backend v2, giữ khóa nhà cung cấp ở server. Dùng luồng đối tác, công bố và xét duyệt đang có. Bàn giao commit và bằng chứng mở hướng dẫn, gợi ý, nhập ngưỡng thủ công, công bố rồi kiểm với hồ sơ iOS ở mốc test chung.
```
